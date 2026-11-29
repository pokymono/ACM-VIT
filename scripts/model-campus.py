"""Author the missing campus architecture in Blender, in the source GLB's coordinate system.

Run: blender --background --python scripts/model-campus.py
The .blend keeps the campus in a reference collection. The additions and the
sculpture's VIT sign override are exported to campus-additions.glb.
"""
import bpy, bmesh, math, os
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
(ROOT / '.recon').mkdir(exist_ok=True)
(ROOT / 'assets/campus').mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0

def point(p):
    # glTF Y-up -> Blender Z-up; the exporter reverses this transform.
    return (p[0], -p[2], p[1])

def material(name, color):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = .75
    return m

concrete = material('Warm concrete', (.62, .60, .55))
slab_material = material('Floor and roof edges', (.38, .42, .44))
frame_material = material('Window frames', (.15, .19, .22))
glass_material = material('Recessed glazing', (.20, .30, .36))
paving_material = material('Paving', (.46, .45, .42))

bpy.ops.import_scene.gltf(filepath=str(ROOT / 'public/models/city-model.glb'))
base = list(bpy.context.selected_objects)
base_collection = bpy.data.collections.new('01 Original campus - existing meshes')
scene.collection.children.link(base_collection)
walkway = None
for obj in base:
    for c in list(obj.users_collection): c.objects.unlink(obj)
    base_collection.objects.link(obj)
    if obj.name == 'SurfCylinder':
        walkway = obj
        # TAGRED is six disconnected letter solids on the existing sign panel.
        # Remove only those vertices; the panel and sculpture stay intact.
        bm = bmesh.new(); bm.from_mesh(obj.data)
        letters = []
        for v in bm.verts:
            p = obj.matrix_world @ v.co
            x,y,z = p.x,p.z,-p.y
            if -5.04<x<-4.08 and 25.30<y<26.78 and 16.13<z<23.55:
                letters.append(v)
        assert len(letters)>500, 'Could not locate the original sign lettering'
        bmesh.ops.delete(bm,geom=letters,context='VERTS')
        bm.to_mesh(obj.data); bm.free()
        obj.location += Vector(point((.046, -.053, -12.122)))
        obj['replaces_source'] = 'SurfCylinder'
        obj['purpose'] = 'Original sculpture and sign panel, with the old lettering removed'
    elif obj.name == 'SMV': obj.location += Vector(point((135.123, 1.188, -22.633)))
    elif obj.name == 'Cube':
        # The video uses an extended plot; keep the original slab available for inspection.
        obj.hide_render = True
        obj.hide_set(True)
    obj['source'] = 'Original city-model.glb, preserved mesh'

addition_collection = bpy.data.collections.new('02 Authored architecture')
scene.collection.children.link(addition_collection)
objects = []

# Lettering remains real extruded geometry in the same plane as the old sign.
font = bpy.data.curves.new('VIT lettering','FONT')
font.body='VIT'
font.font=bpy.data.fonts.load(str(ROOT/'public/fonts/keystatic/PolySans-Neutral.otf'))
font.extrude=.05
font.resolution_u=4
text=bpy.data.objects.new('Sculpture / VIT lettering',font)
addition_collection.objects.link(text)
for obj in bpy.context.selected_objects: obj.select_set(False)
text.select_set(True); bpy.context.view_layer.objects.active=text
bpy.ops.object.convert(target='MESH')
text=bpy.context.view_layer.objects.active
lo=[min(v.co[a] for v in text.data.vertices) for a in range(3)]
hi=[max(v.co[a] for v in text.data.vertices) for a in range(3)]
# The reference uses light capitals across roughly three quarters of the panel.
scale_x=6.0/(hi[0]-lo[0])
scale_y=3.0/(hi[1]-lo[1])
centre=(-4.5610815+.046,28.8-.053,19.92395-12.122)
for v in text.data.vertices:
    horizontal=(v.co.x-(lo[0]+hi[0])/2)*scale_x
    vertical=(v.co.y-(lo[1]+hi[1])/2)*scale_y
    depth=(v.co.z-(lo[2]+hi[2])/2)/(hi[2]-lo[2])*.934631
    v.co=point((centre[0]-depth,centre[1]+vertical,centre[2]+horizontal))
bm=bmesh.new();bm.from_mesh(text.data)
bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
bm.to_mesh(text.data);bm.free()
text.data.materials.append(frame_material)
text['purpose']='Extruded VIT lettering centered on the original sculpture sign'
text['text']='VIT'
objects.append(text)

class Mesh:
    def __init__(self): self.vertices, self.faces = [], []
    def face(self, vertices):
        start = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.append(tuple(range(start, start + len(vertices))))
    def box(self, x0, y0, z0, x1, y1, z1):
        self.extrude([(x0,z0),(x1,z0),(x1,z1),(x0,z1)], y0, y1)
    def extrude(self, outline, y0, y1):
        self.face([(x,y0,z) for x,z in reversed(outline)])
        self.face([(x,y1,z) for x,z in outline])
        for (x,z),(xx,zz) in zip(outline, outline[1:]+outline[:1]):
            self.face([(x,y0,z),(xx,y0,zz),(xx,y1,zz),(x,y1,z)])
    def finish(self, name, purpose, mat=concrete):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([point(p) for p in self.vertices], [], self.faces)
        mesh.update()
        bm = bmesh.new(); bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00001)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh); bm.free()
        mesh.validate()
        obj = bpy.data.objects.new(name, mesh)
        addition_collection.objects.link(obj)
        obj.data.materials.append(mat)
        obj['purpose'] = purpose
        objects.append(obj)
        return obj

def slab(name, outline, y0, thickness, purpose):
    m=Mesh(); m.extrude(outline,y0,y0+thickness); return m.finish(name,purpose,slab_material)

def rectangle(x0,z0,x1,z1): return [(x0,z0),(x1,z0),(x1,z1),(x0,z1)]

# A wall is a closed shell with actual rectangular apertures and four reveal faces.
# Coplanar grid edges disappear when feature edges are extracted from the surface.
def wall(name, a, b, height, openings=(), thickness=.85, divisions=None):
    dx,dz=b[0]-a[0],b[1]-a[1]; length=math.hypot(dx,dz); dx/=length; dz/=length
    nx,nz=-dz,dx
    def p(s,y,d=0): return (a[0]+s*dx+d*nx,y,a[1]+s*dz+d*nz)
    holes=[h for h in openings if 0<h[0]<h[2]<length and 0<=h[1]<h[3]<height]
    xs=sorted(set([0,length]+[h[i] for h in holes for i in [0,2]]))
    ys=sorted(set([0,height]+[h[i] for h in holes for i in [1,3]]))
    active=set()
    for i in range(len(xs)-1):
        for j in range(len(ys)-1):
            sx=(xs[i]+xs[i+1])/2; sy=(ys[j]+ys[j+1])/2
            if not any(h[0]<sx<h[2] and h[1]<sy<h[3] for h in holes): active.add((i,j))
    m=Mesh()
    for i,j in active:
        s,t=xs[i:i+2]; y,z=ys[j:j+2]
        for d in [0,thickness]: m.face([p(s,y,d),p(t,y,d),p(t,z,d),p(s,z,d)])
        for neighbor,edge in [((i-1,j),[(s,y),(s,z)]),((i+1,j),[(t,y),(t,z)]),((i,j-1),[(s,y),(t,y)]),((i,j+1),[(s,z),(t,z)])]:
            if neighbor not in active:
                (s0,y0),(s1,y1)=edge; m.face([p(s0,y0),p(s1,y1),p(s1,y1,thickness),p(s0,y0,thickness)])
    m.finish(name,'Load-bearing facade with window and door openings')
    glazing=Mesh(); frames=Mesh()
    for index,(s0,y0,s1,y1) in enumerate(holes):
        # Thin closed glazing sheets and jamb-aligned mullions sit inside each reveal.
        for d in [.65,.72]: glazing.face([p(s0,y0,d),p(s1,y0,d),p(s1,y1,d),p(s0,y1,d)])
        for edge in [[(s0,y0),(s1,y0)],[(s1,y0),(s1,y1)],[(s1,y1),(s0,y1)],[(s0,y1),(s0,y0)]]:
            (s,y),(t,z)=edge; glazing.face([p(s,y,.65),p(t,z,.65),p(t,z,.72),p(s,y,.72)])
        count=divisions[index] if divisions else max(1,round((s1-s0)/2.8))
        for k in range(1,count):
            s=s0+(s1-s0)*k/count; w=.12
            for d in [.05,.55]: frames.face([p(s-w,y0,d),p(s+w,y0,d),p(s+w,y1,d),p(s-w,y1,d)])
            for edge in [[(s-w,y0),(s+w,y0)],[(s+w,y0),(s+w,y1)],[(s+w,y1),(s-w,y1)],[(s-w,y1),(s-w,y0)]]:
                (ss,y),(tt,z)=edge; frames.face([p(ss,y,.05),p(tt,z,.05),p(tt,z,.55),p(ss,y,.55)])
    if holes: glazing.finish(name+' / glazing','Glass sheets fitted to the facade apertures',glass_material)
    if frames.faces: frames.finish(name+' / mullions','Vertical dividers fitted inside window openings',frame_material)

FLOORS=[0,9.6,19.2,28.8,38.4,48.0,58.85]
# The tall rear block has two projecting side bays and a recessed centre facade.
REAR=[(146.6,-217.5),(146.6,-236.7),(154.1,-236.7),(154.1,-239.7),(217.5,-239.7),(217.5,-236.7),(224.5,-236.7),(224.5,-217.5),(201.9,-217.5),(201.9,-235.2),(167.7,-235.2),(167.7,-217.5)]

for f,y in enumerate(FLOORS[:-1]):
    slab(f'Tower / rear block / floor {f}',REAR,y,.65,'Continuous floor plate following the recessed building footprint')
slab('Tower / rear block / roof',REAR,58.85,.8,'Roof slab on the same footprint as the supporting facades')
for i,(a,b) in enumerate(zip(REAR,REAR[1:]+REAR[:1])):
    length=math.dist(a,b); openings=[]
    # Windows belong to the occupied side bays. The recessed central service
    # core and the narrow corner piers are solid on both front and back.
    for floor in range(6):
        y=FLOORS[floor]
        spans=[]
        if i in [0,6]: spans=[(1.8,length-1.8)]
        elif i==3:
            spans=[(1.36,19.2),(47.76,62.76)] if floor==5 else [(11.2,19.2),(47.8,55.9)]
        elif i==7: spans=[(7.6,15.8)]
        elif i==11: spans=[(6.6,12.24)]
        openings.extend((s0,y+2.1,s1,y+7.6) for s0,s1 in spans)
    wall(f'Tower / rear block / facade {i:02d}',a,b,58.85,openings)

# The lower teaching wings step toward the entrance instead of filling the tall rear block.
MIDDLE=rectangle(146.6,-217.5,224.5,-177)
FRONT=rectangle(154.1,-177,217.5,-148.3)
for name,outline,levels,height in [('middle wing',MIDDLE,FLOORS[:5],40.8),('front wing',FRONT,FLOORS[:4],28.8)]:
    for f,y in enumerate(levels):
        if y>=height: continue
        if name=='front wing' and y>=19.2:
            # Leave the central hall open above its entrance mezzanine.
            for side,x0,x1 in [('west',154.1,167.7),('east',201.9,217.5)]:
                slab(f'Tower / {name} / {side} floor {f}',rectangle(x0,-177,x1,-148.3),y,.6,'Side-wing floor ending at the central atrium void')
        else: slab(f'Tower / {name} / floor {f}',outline,y,.6,'Floor plate shared by the surrounding wing walls')
    if name=='front wing':
        for side,x0,x1 in [('west',154.1,167.7),('east',201.9,217.5)]:
            slab(f'Tower / {name} / {side} roof',rectangle(x0,-177,x1,-148.3),height,.65,'Roof of the lower wing beside the taller atrium')
    else: slab(f'Tower / {name} / roof',outline,height,.65,'Continuous roof carried by the wing walls')
    for i,(a,b) in enumerate(zip(outline,outline[1:]+outline[:1])):
        length=math.dist(a,b); holes=[]
        # Omit the rear party wall where the next block is attached.
        if i==0: continue
        if name=='front wing' and i==2:
            # The central hall owns this part of the facade; do not stack two walls.
            for side,c,d in [('east',(217.5,-148.3),(201.9,-148.3)),('west',(167.7,-148.3),(154.1,-148.3))]:
                length=math.dist(c,d); holes=[]
                for y in FLOORS[:3]:
                    for j in range(2):
                        bay=length/2
                        holes.append((j*bay+1,y+2.1,(j+1)*bay-1,y+7.6))
                wall(f'Tower / front wing / {side} front facade',c,d,height,holes)
            continue
        count=max(1,round(length/11)); bay=length/count
        for f,y in enumerate(FLOORS):
            if y+7.6>=height: continue
            for j in range(count):
                holes.append((j*bay+1.6,y+2.1,(j+1)*bay-1.6,y+7.6))
        wall(f'Tower / {name} / facade {i}',a,b,height,holes)

# A double-height central hall projects forward between the lower side wings.
HALL=rectangle(167.7,-177,201.9,-148.3)
slab('Tower / central hall / roof',HALL,40.8,.65,'Roof over the taller central hall')
wall('Tower / central hall / front',(201.9,-148.3),(167.7,-148.3),40.8,[(1.5,0,32.7,8),(1.5,12,32.7,39.2)],divisions=[4,1])
for x,a,b in [(167.7,(167.7,-148.3),(167.7,-177)),(201.9,(201.9,-177),(201.9,-148.3))]:
    wall(f'Tower / central hall / side {x}',a,b,40.8,[(2,30,26.7,39.2)])

slab('Tower / middle wing / overhanging roof',rectangle(139.5,-222.6,229,-171.9),40.8,2.4,'Roof fascia and weather protection over the lower wing')
# Three shallow balcony ledges attach to the side bays, at real floor levels.
for side,x0,x1 in [('west',144.3,146.6),('east',224.5,227.0)]:
    for f in [1,3,5]:
        slab(f'Tower / {side} balcony / floor {f}',rectangle(x0,-236.7,x1,-217.5),FLOORS[f],.55,'Cantilevered side balcony slab connected to the facade')

# The portico is one canopy, one paved base and four equal circular columns.
slab('Tower / entrance / canopy',rectangle(173.6,-146.5,198,-109.5),12,.65,'Entrance weather canopy carried by four columns')
slab('Tower / entrance / plinth',rectangle(173.1,-146.5,198.5,-109),-.5,.4,'Raised entrance landing')
for ix,x in enumerate([178.327,193.270]):
    for iz,z in enumerate([-134.444,-113.734]):
        m=Mesh(); n=32
        outline=[(x+1.5*math.cos(i*2*math.pi/n),z+1.5*math.sin(i*2*math.pi/n)) for i in range(n)]
        m.extrude(outline,-.5,12)
        m.finish(f'Tower / entrance / column {ix+1}-{iz+1}','Circular column joining the entrance landing to the canopy')

# Continuous ribbons with closed quad paving slabs; no independently fitted line pieces.
def path(name,points,width,step,rows=4):
    centres=[]
    for i in range(len(points)-1):
        p0=points[max(0,i-1)];p1=points[i];p2=points[i+1];p3=points[min(len(points)-1,i+2)]
        for j in range(max(2,math.ceil(math.dist(p1,p2)/step))):
            t=j/max(2,math.ceil(math.dist(p1,p2)/step)); t2=t*t; t3=t2*t
            centres.append(tuple(.5*(2*p1[a]+(-p0[a]+p2[a])*t+(2*p0[a]-5*p1[a]+4*p2[a]-p3[a])*t2+(-p0[a]+3*p1[a]-3*p2[a]+p3[a])*t3) for a in range(2)))
    centres.append(points[-1]); sides=[]
    for i,p in enumerate(centres):
        a=centres[max(0,i-1)];b=centres[min(len(centres)-1,i+1)];dx,dz=b[0]-a[0],b[1]-a[1];ln=math.hypot(dx,dz);nx,nz=-dz/ln,dx/ln
        sides.append([(p[0]+nx*width/2,p[1]+nz*width/2),(p[0]-nx*width/2,p[1]-nz*width/2)])
    m=Mesh()
    for i in range(len(sides)-1):
        # Individual paving panels explain the transverse joints visible in wireframe.
        a,b=sides[i],sides[i+1]
        for row in range(rows):
            t0=(row+.006)/rows; t1=(row+1-.006)/rows
            ends=[]
            for t in [t0,t1]:
                p=tuple(a[0][k]+(a[1][k]-a[0][k])*t for k in range(2))
                q=tuple(b[0][k]+(b[1][k]-b[0][k])*t for k in range(2))
                ends.append([tuple(p[k]+(q[k]-p[k])*.006 for k in range(2)),tuple(q[k]+(p[k]-q[k])*.006 for k in range(2))])
            m.extrude([ends[0][0],ends[1][0],ends[1][1],ends[0][1]],-.60,-.44)
    m.finish(name,'Continuous paved route, with joined rectangular paving panels',paving_material)

# Centreline landmarks are measured on the reference's ground plane. The model
# is a small set of continuous paved routes, with actual tile joints.
path('Site / main paved route',[(-112,-94.1),(-50,-94),(0,-93.5),(80,-91.8),(105,-91.4),(140,-92.7),(170,-91.6),(250,-89.3),(346,-86.9)],6,1.3)
path('Site / sculpture path',[(-130.52,9.85),(-72.41,9.14),(-34.85,7.99),(-23.63,9.77),(-18.61,3.57),(-11.02,-6.65),(-5.63,-11.44),(0.02,-12.97),(3.81,-10.68),(12.45,-.95),(16.36,10.37),(20.30,13.82),(27.52,13.07),(42.10,16.65),(98.03,32.24),(139.06,41.91),(169.79,49.86)],5.4,1.3)
oval=[(-1.48+5.5*math.cos(i*2*math.pi/32),7.06+8.5*math.sin(i*2*math.pi/32)) for i in range(33)]
path('Site / sculpture garden oval',oval,1.9,1.3,2)
# Thin site foundation follows one closed, inspectable perimeter.
slab('Site / foundation',rectangle(-133.2,-296.6,455,53.3),-1.07,.47,'Single site foundation supporting the original campus and the added tower')

# Save an editable model containing the untouched base meshes and named additions.
for obj in bpy.context.selected_objects: obj.select_set(False)
for obj in objects+[walkway]: obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
blend=ROOT/'assets/campus/campus.blend'
bpy.ops.export_scene.gltf(filepath=str(ROOT/'assets/campus/campus-additions.glb'),export_format='GLB',use_selection=True,export_extras=True,export_texcoords=False)
print(f'Authored {len(objects)} named architectural objects',flush=True)

# Solid inspection render: surfaces and openings must make sense without wireframe.
for obj in base: obj.hide_render=True
for obj in objects:
    if not obj.name.startswith('Tower /'): obj.hide_render=True
world=scene.world or bpy.data.worlds.new('World');scene.world=world;world.use_nodes=True
world.node_tree.nodes['Background'].inputs['Color'].default_value=(.11,.13,.16,1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value=.6
bpy.ops.object.light_add(type='AREA',location=point((100,180,-80)));light=bpy.context.object;light.data.energy=220000;light.data.shape='DISK';light.data.size=130
light.rotation_euler=(Vector(point((185,25,-195)))-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=point((45,115,-35)));cam=bpy.context.object;cam.rotation_euler=(Vector(point((185,25,-195)))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=145;scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=16
scene.render.resolution_x=1000;scene.render.resolution_y=900;scene.render.resolution_percentage=100
scene.render.filepath=str(ROOT/'.recon/tower-solid.png');bpy.ops.render.render(write_still=True)

# Keep the complete campus visible and framed when the editable source is opened.
for obj in base:
    if obj.name != 'Cube': obj.hide_render=False
for obj in objects: obj.hide_render=False
target=Vector(point((140,12,-130)))
cam.location=Vector(point((-170,235,155)))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.ortho_scale=570
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.region_3d.view_location=target
            space.region_3d.view_distance=540
            space.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            space.clip_end=5000
            space.shading.type='SOLID'
            space.shading.color_type='MATERIAL'
scene.render.filepath='//../../.recon/campus-solid.png'
bpy.ops.wm.save_as_mainfile(filepath=str(blend))
scene.render.filepath=str(ROOT/'.recon/campus-solid.png');bpy.ops.render.render(write_still=True)
print(f'Saved editable campus model: {blend}',flush=True)
