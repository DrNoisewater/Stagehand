"""The speaker and the microphone on the rig board (Blender's bpy).
  python props.py monitor|mic out.png 620 32
Then save-props.py trims and saves them; the guitars come from guitars.py."""
import bpy, math, sys
from mathutils import Vector
what, out, px, samples = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; M = .01   # 1 unit here = 1 cm
def link(o): sc.collection.objects.link(o); return o
def mat(n, col, metal=0, rough=.4, coat=0, bump=0, scale=40):
    m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1); b.inputs['Metallic'].default_value=metal; b.inputs['Roughness'].default_value=rough; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.08
    if bump:
        t=nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=6; c=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(c.outputs['Object'],t.inputs['Vector'])
        u=nt.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value=bump; u.inputs['Distance'].default_value=.01; nt.links.new(t.outputs['Fac'],u.inputs['Height']); nt.links.new(u.outputs['Normal'],b.inputs['Normal'])
    return m
def slab(name, pts, depth, bev, m, z=0, smooth=True, holes=()):
    """a flat shape with a rounded edge; smooth: the points are joined by a flowing line"""
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='2D'; cu.fill_mode='BOTH'; cu.extrude=depth/2*M; cu.bevel_depth=bev*M; cu.bevel_resolution=5; cu.resolution_u=24
    for P in (pts,*holes):
        if smooth and P is pts:
            s=cu.splines.new('BEZIER'); s.bezier_points.add(len(P)-1)
            for q,(x,y) in zip(s.bezier_points,P): q.co=(x*M,y*M,0); q.handle_left_type=q.handle_right_type='AUTO'
        else:
            s=cu.splines.new('POLY'); s.points.add(len(P)-1)
            for q,(x,y) in zip(s.points,P): q.co=(x*M,y*M,0,1)
        s.use_cyclic_u=True
    o=link(bpy.data.objects.new(name,cu)); o.location=(0,0,z*M); cu.materials.append(m); return o
def box(x0,y0,x1,y1,depth,m,z,bev=.05): return slab('b',[(x0,y0),(x1,y0),(x1,y1),(x0,y1)],depth,bev,m,z,smooth=False)
def cyl(x,y,z,r,h,m,seg=48,bev=.04,rot=None):
    me=bpy.data.meshes.new('c'); import bmesh; bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=r*M,radius2=r*M,depth=h*M)
    if bev: bmesh.ops.bevel(bm,geom=[e for e in bm.edges if abs(e.verts[0].co.z-e.verts[1].co.z)<1e-6],offset=bev*M,segments=3,affect='EDGES')
    bm.to_mesh(me); bm.free(); [setattr(p,'use_smooth',True) for p in me.polygons]; o=link(bpy.data.objects.new('c',me)); o.location=(x*M,y*M,z*M); me.materials.append(m)
    if rot: o.rotation_euler=rot
    return o
def lathe(prof, m, loc=(0,0,0), rot=(0,0,0), n=96):
    v=[];f=[]
    for r,z in prof: v+=[(r*M*math.cos(2*math.pi*i/n),r*M*math.sin(2*math.pi*i/n),z*M) for i in range(n)]
    for k in range(len(prof)-1):
        for i in range(n): j=(i+1)%n; f.append((k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i))
    me=bpy.data.meshes.new('l'); me.from_pydata(v,[],f); me.update(); [setattr(p,'use_smooth',True) for p in me.polygons]; o=link(bpy.data.objects.new('l',me)); o.location=[q*M for q in loc]; o.rotation_euler=rot; me.materials.append(m); return o
chrome=mat('chrome',(.75,.74,.72),1,.16); steel=mat('steel',(.55,.54,.52),1,.3); black=mat('black',(.012,.012,.013),0,.32); cream=mat('cream',(.78,.70,.52),0,.35)
def monitor():
    sh=mat('shell',(.045,.043,.041),0,0.5,0,.06,220); b=box(-9.5,-15,9.5,15,8,sh,0,.55)
    front=4.55
    cone=mat('cone',(.10,.095,.088),0,.7,0,.1,90); gold=mat('gold',(.55,.37,.13),1,.3); rub=mat('rub',(.015,.015,.015),0,.45)
    f=front+1.6
    lathe([(7.6,-1.7),(7.6,.2),(7.1,.45),(6.7,.3),(6.55,.05)],steel,(0,-4.2,f)); lathe([(6.7,.1),(6.3,.6),(5.6,.6),(5.2,.05)],rub,(0,-4.2,f)); lathe([(5.25,.1),(3.8,-.6),(2.0,-1.3)],cone,(0,-4.2,f)); lathe([(2.05,-1.3),(1.8,-.6),(1.1,-.15),(.01,0)],gold,(0,-4.2,f))
    lathe([(3.6,0),(3.6,.25),(3.2,.4),(2.0,-.1),(1.5,-.25)],rub,(0,8.6,front)); lathe([(1.55,-.2),(1.3,.35),(.7,.7),(.01,.8)],gold,(0,8.6,front))
    for x in(-8,8):
        for y in(-13.5,13.5): cyl(x,y,front,.35,.15,steel,24,.03)
    led=mat('led',(.1,.8,.3),0,.3); led.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value=(.15,1,.4,1); led.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=4; cyl(6.6,-12.9,front+.05,.28,.2,led,24,.03)
    return (0,0,33)
def mic():
    """a stage mic on a short stand, side on, pointing right"""
    dk=mat('dk',(.05,.05,.052),.4,.42); grille=mat('gr',(.09,.09,.09),.8,.38,0,.8,260)
    r=(0,math.pi/2,0)
    lathe([(0,-7.6),(.75,-7.6),(.85,-7.4),(.95,-6.6),(.95,-6.2),(1.15,-5.6),(1.2,2.6),(1.45,3.4),(1.5,3.6)],dk,(0,0,0),r)
    lathe([(1.5,3.6),(1.6,3.75),(1.6,4.1),(1.5,4.2)],steel,(0,0,0),r); lathe([(1.5,4.2),(1.55,4.5),(1.55,6.3),(1.35,6.8),(.8,7.05),(0,7.1)],grille,(0,0,0),r)
    lathe([(1.35,-1.6),(1.45,-1.5),(1.45,1.1),(1.35,1.2)],black,(0,0,0),r); lathe([(.0,-8.9),(.55,-8.9),(.62,-8.7),(.62,-7.6)],chrome,(0,0,0),r)
    up=(math.pi/2,0,0)
    lathe([(.0,0),(.8,0),(.8,2.4),(.42,2.8),(.42,17.2),(0,17.2)],steel,(-.2,-1.2,0),up); lathe([(0,0),(4.6,0),(4.6,.5),(4.0,1.1),(.9,1.5),(0,1.5)],dk,(-.2,-19.6,0),(-math.pi/2,0,0))
    return (-.6,-6.6,27)
cx,cy,span={'monitor':monitor,'mic':mic}[what]()
def area(x,y,z,sx,sy,e,col=(1,1,1)):
    l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=sx; l.size_y=sy; l.energy=e; l.color=col; o=link(bpy.data.objects.new('a',l)); o.location=(x,y,z); o.rotation_euler=(Vector((0,cy*M,0))-o.location).to_track_quat('-Z','Y').to_euler()
area(-1.6,1.9,2.2,1.1,.9,58,(1,.955,.88)); area(2.2,.3,1.1,.3,2.0,9,(.84,.91,1)); area(-.2,-2.2,1.2,2.0,.35,4,(1,.88,.74))
wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; wt=wd.node_tree; g=wt.nodes.new('ShaderNodeTexCoord'); n=wt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=2.6; wt.links.new(g.outputs['Generated'],n.inputs['Vector']); ra=wt.nodes.new('ShaderNodeValToRGB'); e=ra.color_ramp.elements; e[0].position=.4; e[0].color=(.05,.05,.055,1); e[1].position=.62; e[1].color=(.9,.88,.85,1); wt.links.new(n.outputs['Fac'],ra.inputs['Fac']); wt.links.new(ra.outputs['Color'],wt.nodes['Background'].inputs['Color']); wt.nodes['Background'].inputs['Strength'].default_value=.5
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=span*M; co=link(bpy.data.objects.new('c',cam)); co.location=(cx*M,cy*M,5); sc.camera=co
ar={'monitor':.70,'mic':.75}[what]
sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.device='CPU'; sc.render.film_transparent=True; sc.render.resolution_y=px; sc.render.resolution_x=int(px*ar)
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - High Contrast'; sc.view_settings.exposure=.45; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
