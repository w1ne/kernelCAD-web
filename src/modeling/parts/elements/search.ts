// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import type { PartRecord } from '../../../shared/parts/types';
import { elementRecord, type ElementFamilySpec, type ElementRequest } from './types';
import { elementFamilySpecs, isElementFamily, listElementCatalogSeedEntries, resolveElement,
  ROBOTICS_COTS_FAMILIES } from './registry';

export interface ElementSearchOpts {
  category?: string;
  family?: string;
  standard?: string;
  tag?: string;
  limit?: number;
}

export function isElementLibraryQuery(query: string, opts: ElementSearchOpts = {}): boolean {
  if (isElementFamily(opts.family ?? '')) return true;
  return findFamily(query) !== undefined;
}

export function searchElementLibrary(query: string, opts: ElementSearchOpts = {}): PartRecord[] {
  const spec = familySpecForSearch(query, opts);
  if (spec === undefined || !isCategoryAllowed(opts.category, spec)) return [];
  const tag = opts.tag?.toLowerCase();
  return searchCandidates(spec, query)
    .map((request) => elementRecord(resolveElement(request)))
    .filter((record) => matchesSearchFilters(record, opts, tag))
    .slice(0, opts.limit ?? 5000);
}

/** The explicit `opts.family` when it names an element family, else the family the query implies. */
function familySpecForSearch(query: string, opts: ElementSearchOpts): ElementFamilySpec | undefined {
  const family = isElementFamily(opts.family ?? '') ? opts.family : findFamily(query);
  if (family === undefined) return undefined;
  return elementFamilySpecs().find((candidate) => candidate.family === family);
}

/** One request for an explicit size, else every catalog seed of the family; [] when the length is out of range. */
function searchCandidates(spec: ElementFamilySpec, query: string): ElementRequest[] {
  const { family } = spec;
  const requestedSize = sizeForQuery(spec, query);
  if (requestedSize === 'UNSUPPORTED') return [];
  const lengthMm = lengthForQuery(family, query, requestedSize);
  if (!isLengthInRange(lengthMm, spec)) return [];
  if (requestedSize === undefined) {
    if (hasExplicitUnsupportedSize(spec, query)) return [];
    return listElementCatalogSeedEntries().filter((entry) => entry.family === family);
  }
  return [{ family, size: requestedSize, ...(lengthMm === undefined ? {} : { lengthMm }) }];
}

/** 'mechanical' stays the umbrella for every element family. */
function isCategoryAllowed(category: string | undefined, spec: ElementFamilySpec): boolean {
  return category === undefined || category === 'mechanical' || category === spec.category;
}

function isLengthInRange(lengthMm: number | undefined, spec: ElementFamilySpec): boolean {
  if (lengthMm === undefined || spec.lengthMm === undefined) return true;
  return lengthMm >= spec.lengthMm.min && lengthMm <= spec.lengthMm.max;
}

function matchesSearchFilters(record: PartRecord, opts: ElementSearchOpts, tag: string | undefined): boolean {
  if (opts.family !== undefined && record.family !== opts.family) return false;
  if (opts.standard !== undefined && record.standard !== opts.standard) return false;
  return tag === undefined || record.tags.some((item) => item.toLowerCase() === tag);
}

const FAMILY_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/standoff/, 'hex-standoff'],
  [/caster/, 'ball-caster'],
  [/(motor|servo)(mount|bracket)|(tt|n20|nema17|sg90|mg996r)(motor|servo)?bracket/, 'motor-bracket'],
  [/batteryholder|batterybox|cellholder/, 'battery-holder'],
  [/flangedhub|mountinghub|wheelhub|shafthub/, 'flanged-hub'],
  [/wheel|omni/, 'robot-wheel'],
  [/mgn\d+[ch]|hgh\d+ca|hgw\d+cc/, 'linear-carriage'],
  [/(mgn|hgr)\d+/, 'linear-rail'],
  [/lm\d+uu/, 'linear-bearing'],
  [/^(sk|shf)\d+/, 'shaft-support'],
  [/t8flange|antibacklash|leadscrewnut/, 'leadscrew-nut'],
  [/tr8x[248]|leadscrew/, 'leadscrew'],
  [/shaftcollar|collar/, 'shaft-collar'],
  [/jaw|beam|coupler/, 'shaft-coupler'],
  [/gt2|timingpulley/, 'timing-pulley'],
  [/tnut|extrusiontnut/, 'extrusion-t-nut'],
  [/bracket|lplate|tplate/, 'extrusion-bracket'],
  [/extrusion|^(vslot)?(2020|2040|2060|3030|4040|4080)/, 'aluminum-extrusion'],
];

function findFamily(query: string): string | undefined {
  const text = normalize(query);
  if (text.length === 0) return undefined;
  const named = elementFamilySpecs().find((c) => text.includes(normalize(c.family)));
  if (named !== undefined) return named.family;
  const rule = FAMILY_RULES.find(([pattern]) => pattern.test(text));
  if (rule !== undefined) return rule[1];
  // Robotics COTS sizes (TT, N20, 5mm, ...) are too generic to name a family on their own.
  const bySize = elementFamilySpecs().filter((c) => !isRoboticsCots(c.family)).find((c) =>
    Object.keys(c.sizes).some((size) => {
      const normalizedSize = normalize(size);
      // A numeric size such as a 5 mm collar must not match an unrelated
      // designation that merely contains the same digit (for example M5x16).
      if (!/^\d+(?:\.\d+)?$/.test(normalizedSize)) return text.includes(normalizedSize);
      if (text === normalizedSize) return true;
      return c.family === 'shaft-collar'
        && new RegExp(`\\b${normalizedSize}\\s*mm\\b`, 'i').test(query);
    }));
  return bySize?.family;
}

function sizeForQuery(spec: ElementFamilySpec, query: string): string | undefined {
  if (spec.family === 'hex-standoff') return standoffSize(query);
  if (isRoboticsCots(spec.family)) return matchCotsSize(spec.family, query);
  const text = normalize(query);
  const sizes = Object.keys(spec.sizes);
  const exact = sizes.find((size) => text.includes(normalize(size)));
  if (exact !== undefined) return exact;
  return FAMILY_SIZE_PARSERS.get(spec.family)?.(query, text);
}

const COTS_SIZE_MATCHERS = new Map<string, (q: string) => string | undefined>([
  ['motor-bracket', (q) =>
    /\bnema\s*17\b/i.test(q) ? 'NEMA17'
    : /\bmg\s*996\s*r?\b/i.test(q) ? 'MG996R'
    : /\bsg\s*90\b/i.test(q) ? 'SG90'
    : /\bn20\b/i.test(q) ? 'N20'
    : /\btt\b/i.test(q) ? 'TT'
    : undefined],
  ['flanged-hub', (q) => {
    if (/\btt\b/i.test(q)) return 'TT';
    const mmMatch = q.match(/\b(3|4|5|6)\s*mm\b/i);
    return mmMatch ? `${mmMatch[1]}mm` : undefined;
  }],
  ['robot-wheel', (q) =>
    (/\bomni\b/i.test(q) || /\b60\s*mm\b/i.test(q)) ? 'omni-60mm'
    : (/\btt\b/i.test(q) || /\b65\s*x\s*24\b/i.test(q)) ? 'TT-65x24'
    : /\bn20\b/i.test(q) ? (/\b43\s*x\s*19\b/i.test(q) ? 'N20-43x19' : 'N20-34x7')
    : undefined],
  ['ball-caster', (q) =>
    (/\b(?:3\/8|3-8)\b/i.test(q) || (/\bpololu\b/i.test(q) && /\b3\b/i.test(q))) ? 'pololu-3-8'
    : (/\b(?:1\/2|1-2)\b/i.test(q) || (/\bpololu\b/i.test(q) && /\b1\b/i.test(q))) ? 'pololu-1-2'
    : (/\b15\s*mm\b/i.test(q) || /\b15\b/i.test(q)) ? 'metal-15mm'
    : (/\b20\s*mm\b/i.test(q) || /\b20\b/i.test(q)) ? 'metal-20mm'
    : undefined],
  ['battery-holder', (q) =>
    /\baa\b/i.test(q) ? 'AA-4S'
    : /\b18650\b/i.test(q) ? (/\b(?:2s|2|dual|two)\b/i.test(q) ? '18650-2S' : '18650-1S')
    : undefined],
]);

function matchCotsSize(family: string, query: string): string | undefined {
  return COTS_SIZE_MATCHERS.get(family)?.(query.toLowerCase());
}

function hasExplicitUnsupportedSize(spec: ElementFamilySpec, query: string): boolean {
  const q = query.toLowerCase();
  if (spec.family === 'flanged-hub') {
    const mmMatch = q.match(/\b(\d+(?:\.\d+)?)\s*mm\b/i);
    if (mmMatch && !['3', '4', '5', '6'].includes(mmMatch[1])) return true;
  }
  if (spec.family === 'motor-bracket') {
    if (/\b(?:nema\s*(?:23|14|34)|mg90s?|stepper)\b/i.test(q) && !/\b(?:nema\s*17|tt|n20|sg\s*90|mg\s*996)\b/i.test(q)) {
      return true;
    }
  }
  if (spec.family === 'ball-caster') {
    const mmMatch = q.match(/\b(\d+(?:\.\d+)?)\s*mm\b/i);
    if (mmMatch && !['15', '20'].includes(mmMatch[1])) return true;
  }
  return false;
}

function couplerSize(query: string, text: string): string | undefined {
  const kind = text.includes('beam') ? 'beam-' : text.includes('jaw') ? 'jaw-' : '';
  const bore = query.match(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/i);
  return kind && bore ? `${kind}${bore[1]}x${bore[2]}` : undefined;
}

function pulleySize(_query: string, text: string): string | undefined {
  return text.includes('gt220t') ? 'GT2-20T-5' : undefined;
}

function collarSize(query: string): string | undefined {
  return query.match(/\b(5|6|8|10|12|16|20)\s*mm\b/i)?.[1]
    ?? query.match(/collar\s+(5|6|8|10|12|16|20)\b/i)?.[1];
}

/** Fallback size parsers for families whose sizes rarely appear verbatim in a query. */
const FAMILY_SIZE_PARSERS = new Map<string, (query: string, text: string) => string | undefined>([
  ['shaft-coupler', couplerSize],
  ['timing-pulley', pulleySize],
  ['shaft-collar', collarSize],
]);

function isRoboticsCots(family: string): boolean {
  return (ROBOTICS_COTS_FAMILIES as readonly string[]).includes(family);
}

/** 'M3x20 standoff' -> M3-FF; 'M2.5 male-female standoff' -> M2.5-MF. */
function standoffSize(query: string): string | undefined {
  const mMatch = query.match(/\bM\s*(\d+(?:\.\d+)?)(?![\d.])/i);
  if (mMatch === null) return undefined;
  const thread = mMatch[1];
  if (!['2', '2.5', '3'].includes(thread)) {
    return 'UNSUPPORTED';
  }
  if (/\b(?:f-?f|female[-\s]*female)\b/i.test(query)) {
    return `M${thread}-FF`;
  }
  const withoutFemale = query.replace(/\bfemale\b/gi, '');
  const isMale = /\b(?:m-?f|male|stud)\b/i.test(withoutFemale);
  return `M${thread}-${isMale ? 'MF' : 'FF'}`;
}

/** Family-specific '<size> <length>' patterns; group 1 is the length in mm. */
const EXPLICIT_LENGTH_PATTERNS = new Map<string, RegExp>([
  ['linear-rail', /\b(?:MGN|HGR)\s*\d+\s+(\d+(?:\.\d+)?)/i],
  ['aluminum-extrusion',
    /(?:2020|2040|2060|3030|4040|4080|v-slot-2020|v-slot-2040)\s+(?:extrusion\s+)?(\d+(?:\.\d+)?)/i],
  ['leadscrew', /Tr8x[248]\s+(\d+(?:\.\d+)?)/i],
]);

function lengthForQuery(family: string, query: string, size: string | undefined): number | undefined {
  if (family === 'hex-standoff') return parseStandoffLength(query);
  const pattern = EXPLICIT_LENGTH_PATTERNS.get(family);
  if (pattern === undefined || size === undefined) return undefined;
  const explicit = query.match(pattern)?.[1];
  if (explicit !== undefined) return Number(explicit);
  return soleNumberOutsideSize(query, size);
}

/** 'M3x20' or '20mm' or 'M3 standoff 20' -> 20. */
function parseStandoffLength(query: string): number | undefined {
  const length = query.match(/\bM\s*\d+(?:\.\d+)?\s*[x×]\s*(\d+(?:\.\d+)?)/i)?.[1]
    ?? query.match(/(\d+(?:\.\d+)?)\s*mm\b/i)?.[1]
    ?? query.match(/\bstandoff\s+(\d+(?:\.\d+)?)\b/i)?.[1]
    ?? query.match(/\bM\s*\d+(?:\.\d+)?\s+(?:(?:female|male|f|m)[-\s]*(?:female|male|f|m)\s+)?(?:standoff\s+)?(\d+(?:\.\d+)?)\b/i)?.[1];
  return length === undefined ? undefined : Number(length);
}

/** The only number left once the size designation is removed, if exactly one remains. */
function soleNumberOutsideSize(query: string, size: string): number | undefined {
  const values = normalize(query).replace(normalize(size), '').match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  return values.length === 1 ? values[0] : undefined;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9.]/g, '');
}
