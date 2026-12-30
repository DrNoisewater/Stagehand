"""The guitars and basses that stand at the start of a rig: free 3D models photographed front-on, on a stand, with
the same light as the rest of the gear (Blender's bpy). They are from Objaverse (Hugging Face, allenai/objaverse), all
CC BY 4.0; whose they are is in src/renderer/art/rig/CREDITS.txt, by the first letters of the model's number.
  python -I guitars.py 80989fc2.glb out 900 24 1
Arguments: model, output name, height, samples, which side is the front (1 or -1; leave it out to see both), and how
far from the neck a loose string end may stick out (.07 for 8cb0c876, shot at 1240 like d1f04fc9, the rest at 900).
Then save-instruments.py trims and saves them."""
import bpy,sys,math,numpy as np
from mathutils import Vector,Matrix
src,out,px,smp=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); sc=bpy.context.scene
ms=[o for o in sc.objects if o.type=='MESH']; bpy.context.view_layer.update()
def vs(o):
    a=np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',a); a=a.reshape(-1,3)[::max(1,len(o.data.vertices)//4000)]; m=np.array(o.matrix_world); return a@m[:3,:3].T+m[:3,3]
pts=np.concatenate([vs(o) for o in ms])
print(len(ms),'meshes size',np.ptp(pts,axis=0))
c=pts.mean(0); u,s,v=np.linalg.svd(pts-c,full_matrices=False); up,right,fr=v
q=(pts-c)@v.T; lo,hi=q.min(0),q.max(0)
# the heavy end (the body) goes down
wide=lambda a:np.ptp(a[:,1]) if len(a) else 0
if wide(q[q[:,0]>(lo[0]+hi[0])/2]) > wide(q[q[:,0]<(lo[0]+hi[0])/2]): up=-up; q[:,0]*=-1; lo,hi=q.min(0),q.max(0)
# straighten it: the neck decides which way is up
face=int(sys.argv[5]) if len(sys.argv)>5 else 0
if face:
    for _ in range(3):
        h=(q[:,0]-lo[0])/(hi[0]-lo[0]); mids=[]
        for a in np.linspace(.52,.80,15):
            z=q[(h>a)&(h<a+.03)]
            if len(z)>4: mids.append((z[:,0].mean(),(z[:,1].min()+z[:,1].max())/2))
        k=np.polyfit(*zip(*mids),1)[0]; t=math.atan(k); up,right=up*math.cos(t)+np.array(right)*math.sin(t),np.array(right)*math.cos(t)-up*math.sin(t)
        q=(pts-c)@np.array([up,right,fr]).T; lo,hi=q.min(0),q.max(0)
    print('objects',[(o.name,len(o.data.vertices)) for o in ms][:40])
    ax=np.polyval(np.polyfit(*zip(*mids),1),0)
    # loose string ends sticking out of the tuners: snipped
    import bmesh
    for o in ms:
        bm=bmesh.new(); bm.from_mesh(o.data); m=np.array(o.matrix_world); P=np.array([v.co for v in bm.verts]); W=(P@m[:3,:3].T+m[:3,3]-c)@np.array([up,right,fr]).T
        lim=float(sys.argv[6]) if len(sys.argv)>6 else 9
        far=(np.abs(W[:,1]-ax)>lim*(hi[0]-lo[0]))&(W[:,0]>lo[0]+.7*(hi[0]-lo[0])); bm.verts.ensure_lookup_table()
        if far.any(): bmesh.ops.delete(bm,geom=[bm.verts[i] for i in np.where(far)[0]],context='VERTS'); bm.to_mesh(o.data); print('snip',o.name,int(far.sum()))
        bm.free()
    pts=np.concatenate([vs(o) for o in ms if len(o.data.vertices)]); q=(pts-c)@np.array([up,right,fr]).T; lo,hi=q.min(0),q.max(0)
H=hi[0]-lo[0]
for side in (1,-1):
    if face and side!=face:
        if side==1: pass
        else: continue
    f=np.array(fr)*side; r=np.cross(up,f); R=Matrix((r,up,f)); mid=c+up*(lo[0]+hi[0])/2+np.array(right)*(lo[1]+hi[1])/2
    if side==(1):
        root=bpy.data.objects.new('root',None); sc.collection.objects.link(root)
        for o in sc.objects:
            if o.parent is None and o is not root: o.parent=root
        cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co; co.location=(0,0,5); cam.ortho_scale=1.04
        def area(x,y,z,sx,sy,e,col=(1,1,1)):
            l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=sx; l.size_y=sy; l.energy=e; l.color=col; o=bpy.data.objects.new('a',l); sc.collection.objects.link(o); o.location=(x,y,z); o.rotation_euler=(Vector((0,0,0))-o.location).to_track_quat('-Z','Y').to_euler()
        area(-1.4,1.2,1.7,1.0,.9,46,(1,.955,.88)); area(1.8,.1,.9,.3,1.6,9,(.84,.91,1)); area(.1,-1.6,1.2,1.6,.4,6,(1,.88,.74))
        w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; g=nt.nodes.new('ShaderNodeTexCoord'); n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=2.2; ra=nt.nodes.new('ShaderNodeValToRGB'); e=ra.color_ramp.elements; e[0].position=.42; e[0].color=(.06,.06,.065,1); e[1].position=.62; e[1].color=(1,.97,.93,1); nt.links.new(g.outputs['Generated'],n.inputs['Vector']); nt.links.new(n.outputs['Fac'],ra.inputs['Fac']); nt.links.new(ra.outputs['Color'],nt.nodes['Background'].inputs['Color']); nt.nodes['Background'].inputs['Strength'].default_value=.6
    if not bpy.data.objects.get('leg'):
        def bar(a,b,r,rough,metal,col):
            a,b=Vector(a),Vector(b); cu=bpy.data.curves.new('leg','CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=8; cu.use_fill_caps=True; sp=cu.splines.new('POLY'); sp.points.add(1); sp.points[0].co=(*a,1); sp.points[1].co=(*b,1)
            o=bpy.data.objects.new('leg',cu); sc.collection.objects.link(o); m=bpy.data.materials.new('leg'); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*col,1); p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough; cu.materials.append(m)
        for sx in(-1,1):
            bar((sx*.015,-.34,-.075),(sx*.135,-.545,-.075),.0075,.3,.9,(.12,.12,.13)); bar((sx*.128,-.533,-.075),(sx*.141,-.555,-.075),.0115,.6,0,(.012,.012,.012))
            bar((sx*.07,-.487,-.07),(sx*.07,-.503,.05),.0095,.65,0,(.012,.012,.012))
        bar((-.075,-.488,-.075),(.075,-.488,-.075),.0075,.3,.9,(.12,.12,.13))
        co.location=(0,-.035,5); cam.ortho_scale=1.10
    M=(R.to_4x4())@Matrix.Translation(-Vector(mid)); root.matrix_world=Matrix.Scale(1/H,4)@M
    sc.render.engine='CYCLES'; sc.cycles.samples=smp; sc.cycles.use_denoising=True; sc.render.film_transparent=True; sc.render.resolution_y=px; sc.render.resolution_x=int(px*.5); sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.4
    sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=out+('_a.png' if side==1 else '_b.png'); (not face or side==face) and bpy.ops.render.render(write_still=True)
