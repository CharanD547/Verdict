"""Original synthetic closing instrument. Run with Blender 5.2.5 --background --python."""
import bpy
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets"
OUT.mkdir(exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 32
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.get_devices()
gpu = next((d for d in prefs.devices if d.type == 'OPTIX' and 'RTX 5090' in d.name), None)
if gpu:
    prefs.compute_device_type = 'OPTIX'
    for d in prefs.devices: d.use = (d == gpu)
    scene.cycles.device = 'GPU'
print('RENDER_DEVICE', gpu.name if gpu else 'CPU fallback')
scene.render.resolution_x = 1440
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.world.color = (0.035, 0.035, 0.035)

def material(name, color, roughness=1, texture=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    if texture:
        noise = nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = texture
        noise.inputs['Detail'].default_value = 2.5
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .12
        bump.inputs['Distance'].default_value = .008
        mat.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        mat.node_tree.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat

slate = material('Honed dark slate, fine relief', (.027,.031,.034), .92, 175)
cotton = material('300gsm cotton rag, procedural tooth', (.83,.81,.75), 1, 260)
ink = material('Carbon printed type', (.018,.022,.023))
red = material('Oxide red discrepancy ink', (.49,.09,.055))
soft = material('Fine rule grey', (.25,.25,.24))

def cube(name, loc, scale, mat, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new('Soft cut edge', 'BEVEL'); mod.width=bevel; mod.segments=3
        obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return obj

cube('Slate instrument table', (0,0,-.13), (15,10,.18), slate, .035)
paper = cube('Deckled cotton disclosure', (2.02,.03,.005), (5.62,6.45,.038), cotton, .014)
paper.rotation_euler[2] = math.radians(3.5)

# All printed features are parented to the paper, keeping one coherent physical sheet.
def local(x, y, z=.029):
    a=math.radians(3.5)
    return (2.02+x*math.cos(a)-y*math.sin(a), .03+x*math.sin(a)+y*math.cos(a), z)

serif = 'C:/Windows/Fonts/georgia.ttf'
mono = 'C:/Windows/Fonts/consola.ttf'
sans = 'C:/Windows/Fonts/arial.ttf'
fonts = {p: bpy.data.fonts.load(p) for p in (serif,mono,sans)}
def label(txt, x, y, size=.17, mat=ink, face=sans):
    curve = bpy.data.curves.new('Printed '+txt[:22], 'FONT')
    curve.body=txt; curve.size=size; curve.space_character=1.02
    curve.font=fonts[face]; curve.extrude=.00015
    obj=bpy.data.objects.new('Print '+txt[:22],curve)
    bpy.context.collection.objects.link(obj)
    obj.location=local(x,y)
    obj.rotation_euler[2]=math.radians(3.5)
    obj.data.materials.append(mat)
    return obj
def rule(x,y,w,mat=soft,h=.007):
    obj=cube('Printed rule',local(x+w/2,y,.026),(w,h,.001),mat)
    obj.rotation_euler[2]=math.radians(3.5)
    return obj

label('CLOSING DISCLOSURE',-2.45,2.72,.27,ink,serif)
label('SYNTHETIC STUDY / FILE M-495',.57,2.76,.075,soft,mono)
rule(-2.45,2.52,4.9,ink,.016)
label('LOAN COSTS  /  COMPARISON INSTRUMENT',-2.45,2.22,.105,ink,mono)
label('FEE LINE',-2.42,1.83,.10,soft,mono)
label('INITIAL LE',.45,1.83,.10,soft,mono)
label('FINAL CD',1.47,1.83,.10,soft,mono)
rule(-2.43,1.66,4.86)
rows=[
 ('01  Origination charge','$1,500.00','$1,500.00'),
 ('02  Discount points','$2,000.00','$2,000.00'),
 ('03  Admin / compliance fee','$0.00','$495.00'),
 ('B/C Title & recording','$2,600.00','$2,980.00'),
 ('Prepaid interest (15d)','$1,150.68','$1,150.68'),
]
for i,(name,le,cd) in enumerate(rows):
    y=1.31-i*.53
    m=red if i==2 else ink
    label(name,-2.40,y,.151,m,sans)
    label(le,.38,y,.143,m,mono)
    label(cd,1.42,y,.143,m,mono)
    rule(-2.43,y-.17,4.86,red if i==2 else soft,.009 if i==2 else .004)

label('ZERO TOLERANCE  +$495.00',-2.4,-1.69,.13,red,mono)
label('10% BUCKET EXCESS  +$120.00',-2.4,-1.98,.13,ink,mono)
rule(-2.43,-2.09,4.86)
label('LENDER CURE HELD  $615.00',-2.4,-2.39,.155,red,mono)
label('FINANCE CHARGE UNDERSTATED  $495.00',-2.4,-2.68,.112,red,mono)

# Hairline registration bracket isolated around the breach, real raised ink on paper.
for x,y,w in [(-2.50,.08,4.96),(-2.50,-.18,.20),(2.28,-.18,.18)]:
    rule(x,y,w,red,.016)
label('HOLD  /  HUMAN APPROVAL REQUIRED',-.48,-2.99,.092,red,mono)

bpy.ops.object.camera_add(location=(0,0,12))
camera=bpy.context.object
camera.data.type='ORTHO'; camera.data.ortho_scale=14.4
scene.camera=camera

def area(name, location, energy, size, color):
    bpy.ops.object.light_add(type='AREA', location=location)
    light=bpy.context.object;light.name=name
    light.data.energy=energy;light.data.shape='RECTANGLE'
    light.data.size=size;light.data.size_y=.38
    light.data.color=color
    return light

# 0.72m rise over 3.39m run gives atan(0.72/3.39)=12.0 degrees.
rake=area('Twelve degree grazing strip',(-1.37,.65,.74),900,3.9,(1,.79,.61))
fill=area('Overhead 5000K diffused fill',(2.0,1.0,6),280,6.0,(.9,.95,1))

for name, rake_x, rake_energy, fill_energy in [
    ('initial',-5.2,340,18),('climax',-1.37,1100,75),('settled',-.75,560,280)]:
    rake.location.x=rake_x; rake.data.energy=rake_energy
    fill.data.energy=fill_energy
    scene.render.filepath=str(OUT/f'document-{name}.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED',scene.render.filepath)

bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'artwork'/'closing-instrument.blend'))
