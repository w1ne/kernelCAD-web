// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { parse as parseYaml } from 'yaml';

export interface Snippet {
  id: string;
  title: string;
  tags: string[];
  keywords: string[];
  when_to_use: string;
  body: string;       // TypeScript or Python source, fences stripped
  filepath: string;   // for traceability
  /**
   * Repo-relative `.kcad.ts` to evaluate instead of `body`. Used when the
   * real model imports vendor meshes that cannot be copied into a temp
   * snippet. `body` stays as the agent-facing note.
   */
  example?: string;
}

const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
const FENCE_RE = /```(?:typescript|python)\n([\s\S]*?)\n```/g;

export function loadSnippets(rootDir = 'cookbook/snippets', tagsPath = 'cookbook/tags.json'): Snippet[] {
  if (!existsSync(rootDir)) {
    throw new Error(`Cookbook snippets directory not found: ${rootDir}`);
  }
  const allowedTags = new Set<string>(JSON.parse(readFileSync(tagsPath, 'utf8')));
  const files = readdirSync(rootDir)
    .filter((f) => f.endsWith('.md'))
    .sort();

  const snippets: Snippet[] = [];
  for (const file of files) {
    const filepath = join(rootDir, file);
    const raw = readFileSync(filepath, 'utf8');
    snippets.push(parseSnippet(raw, filepath, allowedTags));
  }
  return snippets;
}

function parseFrontmatter(raw: string, filepath: string): { fm: Partial<Snippet>; body: string } {
  const m = FRONTMATTER_RE.exec(raw);
  if (!m) {
    throw new Error(`${filepath}: missing or malformed frontmatter (expected leading '---' fences)`);
  }
  const fm = parseYaml(m[1]) as Partial<Snippet> | null;
  if (!fm || typeof fm !== 'object') {
    throw new Error(`${filepath}: frontmatter did not parse as a YAML object`);
  }
  return { fm, body: m[2] };
}

function validateFrontmatter(fm: Partial<Snippet>, filepath: string, allowedTags: Set<string>): void {
  const required = ['id', 'title', 'tags', 'keywords', 'when_to_use'] as const;
  for (const field of required) {
    if (fm[field] === undefined) {
      throw new Error(`${filepath}: frontmatter missing required field '${field}'`);
    }
  }

  const filenameStem = basename(filepath, extname(filepath));
  if (fm.id !== filenameStem) {
    throw new Error(`${filepath}: filename stem '${filenameStem}' does not match frontmatter id '${fm.id}'`);
  }

  if (!Array.isArray(fm.tags)) {
    throw new Error(`${filepath}: 'tags' must be an array`);
  }
  for (const tag of fm.tags) {
    if (!allowedTags.has(tag)) {
      throw new Error(`${filepath}: unknown tag '${tag}' (add it to cookbook/tags.json with justification)`);
    }
  }

  if (!Array.isArray(fm.keywords) || fm.keywords.length < 1) {
    throw new Error(`${filepath}: 'keywords' must be a non-empty array`);
  }
}

// Body validation — exactly one runnable block in the post-frontmatter text.
function extractCodeFence(body: string, filepath: string): string {
  const matches = [...body.matchAll(FENCE_RE)];
  if (matches.length === 0) {
    throw new Error(`${filepath}: body has no TypeScript or Python code fence`);
  }
  if (matches.length > 1) {
    throw new Error(`${filepath}: exactly one code fence required, found ${matches.length}`);
  }
  return matches[0][1].trim();
}

function validateExample(raw: unknown, filepath: string): string | undefined {
  const example = typeof raw === 'string' ? raw.trim() : undefined;
  if (example === undefined) return undefined;
  if (example.length === 0 || example.startsWith('/') || example.includes('..') || !example.endsWith('.kcad.ts')) {
    throw new Error(`${filepath}: example must be a repo-relative .kcad.ts path`);
  }
  if (!existsSync(example)) {
    throw new Error(`${filepath}: example file not found: ${example}`);
  }
  return example;
}

function parseSnippet(raw: string, filepath: string, allowedTags: Set<string>): Snippet {
  const { fm, body } = parseFrontmatter(raw, filepath);
  validateFrontmatter(fm, filepath, allowedTags);
  const code = extractCodeFence(body, filepath);
  const example = validateExample(fm.example, filepath);
  return {
    id: fm.id as string,
    title: fm.title as string,
    tags: fm.tags as string[],
    keywords: fm.keywords as string[],
    when_to_use: fm.when_to_use as string,
    body: code,
    filepath,
    ...(example !== undefined ? { example } : {}),
  };
}
