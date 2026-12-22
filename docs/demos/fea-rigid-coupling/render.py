# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
"""Render actual native mesh/fields into a short, labelled static-frame demo."""
from pathlib import Path
import hashlib, json, shutil, subprocess, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.colors import Normalize
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
import numpy as np

root, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
proof = json.loads((root/'native-proof.json').read_text())
data = {name:json.loads((root/name/'raw-render-input.json').read_text()) for name in ['distributed','rigid']}
BG, INK, BLUE = '#f5f7f9','#263441','#537b91'
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':13,'text.color':INK})
vmax = max(v['summary']['maxDisplacementMm'] for v in proof['cases'].values())
norm = Normalize(0,vmax)

def model(ax,name,scale=0,field=False,connections=False):
    d=data[name];nodes={int(n):np.array(p) for n,p in d['nodes']}
    u={n:np.array(v) for n,v in zip(d['fields']['nodeIds'],d['fields']['displacement'])}
    tris=[t for s in d['surfaces'] for t in s['tris']]
    vertices=np.array([[nodes[n]+scale*u[n] for n in t] for t in tris])
    if field:
        colors=plt.cm.viridis(norm([sum(np.linalg.norm(u[n]) for n in t)/3 for t in tris]))
    else:
        normal=np.cross(vertices[:,1]-vertices[:,0],vertices[:,2]-vertices[:,0])
        normal/=np.maximum(np.linalg.norm(normal,axis=1)[:,None],1e-12)
        light=np.array([.4,-.5,.75]);light/=np.linalg.norm(light)
        from matplotlib.colors import to_rgb
        colors=np.clip(np.array(to_rgb(BLUE))[None,:]*(.45+.55*np.maximum(0,normal@light))[:,None],0,1)
    ax.add_collection3d(Poly3DCollection(vertices,facecolors=colors,edgecolors='none',antialiased=False))
    if connections:
        point=np.array([105,20,4]);surface=[p for p in nodes.values() if abs(p[0]-90)<1e-6]
        ax.scatter(*point,color='#bd6b32',s=38)
        for p in surface[::max(1,len(surface)//14)]:
            ax.plot([point[0],p[0]],[point[1],p[1]],[point[2],p[2]],color='#bd6b32',alpha=.45,lw=.8)
        ax.quiver(105,20,4,0,0,-16,color='#a23c35',arrow_length_ratio=.2,linewidth=2)
        ax.text(105,20,-17,'200 N',color='#a23c35',fontsize=12)
    ax.set_xlim(-5,115);ax.set_ylim(-10,50);ax.set_zlim(-20,70)
    ax.set_box_aspect((120,60,90));ax.set_proj_type('ortho');ax.view_init(elev=22,azim=-58)
    ax.set_axis_off();ax.set_facecolor(BG)

def page(title,subtitle):
    fig=plt.figure(figsize=(16,9),dpi=100,facecolor=BG)
    fig.text(.04,.93,title,fontsize=28,weight='bold')
    fig.text(.04,.875,subtitle,fontsize=15,color='#526776')
    fig.text(.04,.055,'Local native CalculiX solve · linear static · ideal interface · no physical acceptance',fontsize=13,color='#526776')
    return fig

fig=page('Apply a remote force and moment','One bracket, one reference point and an explicit coupling assumption')
ax=fig.add_axes([.025,.15,.52,.66],projection='3d');model(ax,'rigid',connections=True)
fig.text(.58,.72,"coupling: 'rigid'",fontfamily='DejaVu Sans Mono',fontsize=23,color='#375e7a')
fig.text(.58,.64,'Reference [105, 20, 4] mm',fontsize=18)
fig.text(.58,.58,'Force [0, 0, −200] N',fontsize=18)
fig.text(.58,.52,'Moment [0, 400, 0] N·mm',fontsize=18)
fig.text(.58,.40,'117 selected nodes move as one rigid region.',fontsize=16)
fig.text(.58,.34,'The fixed wall remains at X = 0.',fontsize=16)
fig.text(.58,.24,'Aluminium 6061 · 4 mm target mesh',fontsize=15)
fig.savefig(out/'01_load.png');plt.close(fig)

fig=page('Compare the two boundary models','Same geometry, material and complete wrench · displacement colors share one scale')
for i,name in enumerate(['distributed','rigid']):
    ax=fig.add_axes([.015+.495*i,.2,.48,.60],projection='3d');model(ax,name,scale=20,field=True)
    label='Distributed wrench' if name=='distributed' else 'Ideal rigid interface'
    fig.text(.08+.49*i,.805,label,fontsize=20,weight='bold')
    maximum=proof['cases'][name]['summary']['maxDisplacementMm']
    fig.text(.08+.49*i,.245,f'Maximum structural displacement: {maximum:.6f} mm',fontsize=15)
cax=fig.add_axes([.28,.185,.44,.025]);fig.colorbar(plt.cm.ScalarMappable(norm=norm,cmap='viridis'),cax=cax,orientation='horizontal',label='Displacement magnitude (mm)')
fig.text(.04,.09,'Deformation magnified 20×. Stress remains mesh-limited; neither boundary is a measured physical interface.',fontsize=13)
fig.savefig(out/'02_result.png');plt.close(fig)

c=proof['cases']['rigid']['summary']['rigidCouplings'][0]
fig=page('Read the independent reference motion','The reference lies beyond the solid, so its translation differs from the structural maximum')
ax=fig.add_axes([.015,.2,.48,.60],projection='3d');model(ax,'rigid',scale=20,field=True)
fig.text(.53,.75,'Reference translation (mm)',fontsize=20,weight='bold')
for i,(axis,v) in enumerate(zip('XYZ',c['referenceDisplacementMm'])):
    fig.text(.55,.68-i*.052,f'{axis}  {v:+.8f}',fontfamily='DejaVu Sans Mono',fontsize=17)
fig.text(.53,.46,'Reference rotation (rad)',fontsize=20,weight='bold')
for i,(axis,v) in enumerate(zip('XYZ',c['rotationRad'])):
    fig.text(.55,.39-i*.052,f'{axis}  {v:+.8f}',fontfamily='DejaVu Sans Mono',fontsize=17)
fig.text(.06,.15,'9,401 structural nodes · 5,070 quadratic tetrahedra · source, deck and raw fields retained',fontsize=15)
fig.savefig(out/'03_reference.png');plt.close(fig)
shutil.copyfile(out/'02_result.png',out/'poster.png')
concat=out/'frames.txt';concat.write_text("file '01_load.png'\nduration 4\nfile '02_result.png'\nduration 8\nfile '03_reference.png'\nduration 6\nfile '03_reference.png'\n")
subprocess.run(['ffmpeg','-y','-hide_banner','-loglevel','error','-f','concat','-safe','0','-i',str(concat),'-t','18','-vf','fps=24','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-movflags','+faststart',str(out/'demo.mp4')],check=True)
stream=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(out/'demo.mp4')]))
video=next(s for s in stream['streams'] if s['codec_type']=='video')
assert (video['width'],video['height'])==(1600,900)
assert video['codec_name']=='h264' and abs(float(stream['format']['duration'])-18)<.1
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
receipt={'renderedFromActualNativeFields':True,'temporalSimulationClaim':False,'deformationMagnification':20,'nativeProofSha256':sha(root/'native-proof.json'),'nativeInputs':{n:sha(root/n/'raw-render-input.json') for n in data},'video':{'file':'demo.mp4','bytes':(out/'demo.mp4').stat().st_size,'sha256':sha(out/'demo.mp4'),'durationSeconds':float(stream['format']['duration']),'fps':video['avg_frame_rate'],'frames':video.get('nb_frames'),'width':1600,'height':900},'posterSha256':sha(out/'poster.png')}
(out/'render-receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps(receipt,indent=2))
