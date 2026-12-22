from pathlib import Path
import json,sys,hashlib,subprocess
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

ROOT=Path(__file__).resolve().parent
DATA=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'input'
OUT=Path(sys.argv[2]) if len(sys.argv)>2 else ROOT/'rendered'
OUT.mkdir(exist_ok=True,parents=True)
r=json.loads((DATA/'receipt.json').read_text())
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':15,'axes.titleweight':'bold'})
BG='#f4f6f8';INK='#203440';BLUE='#3478a0';GREEN='#2e8067';RED='#b44d43'
def figure(title,subtitle):
 f=plt.figure(figsize=(16,9),dpi=100,facecolor=BG)
 f.text(.045,.94,title,size=27,weight='bold',color=INK)
 f.text(.045,.895,subtitle,size=15,color='#50616b')
 f.text(.045,.035,'Recorded local KernelCAD validation · Gmsh '+str(r['gmshVersion'])+' · no deployment or hardware claim',size=12,color='#50616b')
 return f
def save(f,name):f.savefig(OUT/name,facecolor=f.get_facecolor());plt.close(f)

f=figure('Preserve the complete remote wrench','Input: 10 N along +X at [0, 0, 10] mm; requested moment about that point: zero')
for i,key in enumerate(['before','after']):
 ax=f.add_subplot(1,2,i+1,projection='3d');ax.set_position([.045+i*.49,.27,.43,.54]);ax.set_facecolor(BG)
 a=r['remoteForce'][key];nodes=r['remoteForce']['nodes'];point=np.array(r['remoteForce']['pointMm'])
 p=np.array([n['at'] for n in nodes]);ax.scatter(*p.T,color=INK,s=35);ax.plot([*p[:,0],p[0,0]],[*p[:,1],p[0,1]],[*p[:,2],p[0,2]],color='#9aabb4')
 ax.scatter(*point,color=BLUE,s=45);ax.quiver(*point,1.5,0,0,color=BLUE,linewidth=3,arrow_length_ratio=.2)
 for node,load in zip(nodes,a['loads']):ax.quiver(*node['at'],*(np.array(load['force'])*.15),color=RED if i==0 else GREEN,linewidth=2,arrow_length_ratio=.14)
 ax.set(xlim=(-2.5,2.5),ylim=(-2,2),zlim=(-4.5,12));ax.set_box_aspect((1,1,1.9));ax.view_init(elev=15,azim=-59)
 ax.set_xlabel('X (mm)');ax.set_ylabel('Y (mm)');ax.set_zlabel('Z (mm)');ax.tick_params(labelsize=9)
 ax.set_title('Original uniform split' if i==0 else 'Corrected equivalent nodal forces',fontsize=18,color=RED if i==0 else GREEN,pad=14)
 moment=a['resultant'][4]
 f.text(.08+i*.49,.12,'Resultant Fy = 0 N; Fx = 10 N\nMy = '+('−100 N·mm' if i==0 else f'{moment:.2e} N·mm'),fontsize=18,color=RED if i==0 else GREEN)
save(f,'01_remote_wrench.png')

f=figure('Reject inverted curved tetrahedra','Same generic 18 × 12 × 4 mm counterbored plate; native mesher target size: 3 mm')
for i,key in enumerate(['before','after']):
 m=json.loads((DATA/key/'mesh.json').read_text());nodes={n[0]:n[1:] for n in m['nodes']};tris=[t for s in m['surfaces'] for t in s['tris']]
 ax=f.add_subplot(1,2,i+1,projection='3d');ax.set_position([.035+i*.49,.24,.45,.56]);ax.set_facecolor(BG)
 poly=Poly3DCollection([[nodes[n] for n in t] for t in tris],facecolor='#c4d2da',edgecolor='#5e7886',linewidth=.28)
 ax.add_collection3d(poly);ax.set(xlim=(0,18),ylim=(0,12),zlim=(0,4));ax.set_box_aspect((18,12,4));ax.view_init(elev=35,azim=-58);ax.set_axis_off()
 q=r['quadraticMesh'][key];ax.set_title(('Original driver' if i==0 else 'Curvature sizing + high-order optimization')+f'\n{len(m["elements"]):,} quadratic tetrahedra',fontsize=17,color=RED if i==0 else GREEN)
 f.text(.075+i*.49,.17,f'Min. Gauss4 Jacobian: {q["minJacobian"]:.6f}\nMin. scaled Jacobian: {q["minScaledJacobian"]:.6f}',fontsize=18,color=RED if i==0 else GREEN)
f.text(.045,.09,'Boundary triangles shown. Acceptance checks quadratic volume elements, including midside nodes.',size=13,color='#50616b')
save(f,'02_curved_mesh.png')

f=figure('Native FEA regression evidence','Both defects reproduce on the original code and pass with the bounded correction')
rows=[('Offset-force resultant','−100 N·mm unwanted moment','3.55 × 10⁻¹³ N·mm residual'),('Curved-element minimum Jacobian','−0.542327','+0.122793'),('Curved-element minimum scaled Jacobian','−0.749900','+0.465848')]
f.text(.05,.79,'Check',weight='bold',size=18,color=INK);f.text(.43,.79,'Original',weight='bold',size=18,color=RED);f.text(.70,.79,'Corrected',weight='bold',size=18,color=GREEN)
for i,row in enumerate(rows):
 y=.70-i*.12
 for x,s,c in zip([.05,.43,.70],row,[INK,RED,GREEN]):f.text(x,y,s,size=16,color=c)
f.text(.05,.31,'Validation: 17 focused tests + 3 analytical cantilever/refinement tests passed.',size=18,color=INK)
f.text(.05,.25,'Changed source passed lint and both TypeScript checks.',size=18,color=INK)
f.text(.05,.15,'The mesh gate rejects empty, nonfinite and nonpositive Jacobian results.\nThese checks establish numerical behavior, not material or contact qualification.',size=16,color='#50616b')
save(f,'03_validation.png')

concat=OUT/'frames.txt';concat.write_text(''.join(f"file '{(OUT/name).resolve()}'\nduration {duration}\n" for name,duration in [('01_remote_wrench.png',6),('02_curved_mesh.png',6),('03_validation.png',5)])+f"file '{(OUT/'03_validation.png').resolve()}'\n")
video=OUT/'native_fea_wrench_mesh_validation.mp4'
cmd=['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',str(concat),'-vf','fps=24,format=yuv420p','-c:v','libx264','-crf','20','-movflags','+faststart',str(video)]
subprocess.run(cmd,check=True)
probe_command=['ffprobe','-v','error','-show_entries','format=duration:stream=codec_name,width,height,avg_frame_rate,nb_frames,duration','-of','json',str(video)]
probe=json.loads(subprocess.check_output(probe_command))
video_stream=next(x for x in probe['streams'] if x.get('codec_name'))
assert float(probe['format']['duration'])>0 and int(video_stream['nb_frames'])>0
receipt={'scope':'Replay of recorded native helper outputs; scientific diagrams use exact saved data. No synthetic solver trajectory.','inputReceiptSha256':hashlib.sha256((DATA/'receipt.json').read_bytes()).hexdigest(),'renderer':str(Path(__file__).name),'ffmpegCommand':cmd,'frames':[{'file':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(OUT.glob('*.png'))],'video':{'file':video.name,'bytes':video.stat().st_size,'sha256':hashlib.sha256(video.read_bytes()).hexdigest()},'durationSeconds':float(probe['format']['duration']),'durationMeasurement':{'tool':'ffprobe','command':probe_command,'formatDurationSeconds':float(probe['format']['duration']),'streamDurationSeconds':float(video_stream['duration']),'frameCount':int(video_stream['nb_frames']),'averageFrameRate':video_stream['avg_frame_rate']},'resolution':[int(video_stream['width']),int(video_stream['height'])]}
(OUT/'render_receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
