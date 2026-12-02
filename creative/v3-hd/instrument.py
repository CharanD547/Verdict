"""Original Closing Engine sculpture and shots. Blender 5.2 / Cycles OptiX."""
import json
import math
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
MEDIA = ROOT / "media"
MEDIA.mkdir(exist_ok=True)
MODE = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "studies"
TAU = math.tau


def material(name, rgb, metal=0, roughness=.35, *, tooth=0, transmission=0, glow=0):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*rgb, 1)
    material.use_nodes = True
    graph = material.node_tree
    surface = graph.nodes.get("Principled BSDF")
    for socket, value in {
        "Base Color": (*rgb, 1), "Metallic": metal, "Roughness": roughness,
        "Transmission Weight": transmission, "Emission Color": (*rgb, 1),
        "Emission Strength": glow, "IOR": 1.48,
    }.items():
        surface.inputs[socket].default_value = value
    anisotropy = next((socket for socket in surface.inputs if socket.name.startswith("Anisotropic") and "Rotation" not in socket.name), None)
    if tooth and anisotropy:
        anisotropy.default_value = .44
    if tooth:
        coordinate = graph.nodes.new("ShaderNodeTexCoord")
        stretch = graph.nodes.new("ShaderNodeVectorMath")
        stretch.operation = "MULTIPLY"
        stretch.inputs[1].default_value = (11, 155, 38)
        grain = graph.nodes.new("ShaderNodeTexNoise")
        grain.inputs["Scale"].default_value = 6
        grain.inputs["Detail"].default_value = 2
        bump = graph.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .26
        bump.inputs["Distance"].default_value = tooth
        graph.links.new(coordinate.outputs["Generated"], stretch.inputs[0])
        graph.links.new(stretch.outputs[0], grain.inputs["Vector"])
        graph.links.new(grain.outputs["Fac"], bump.inputs["Height"])
        graph.links.new(bump.outputs["Normal"], surface.inputs["Normal"])
    return material


def poly(name, outlines, material, bevel=.028, parent=None):
    count = len(outlines[0])
    vertices = [coordinate for outline in outlines for coordinate in outline]
    faces = [tuple(reversed(range(count)))]
    for level in range(len(outlines) - 1):
        a, b = level * count, (level + 1) * count
        faces.extend((a+i, a+(i+1)%count, b+(i+1)%count, b+i) for i in range(count))
    faces.append(tuple(range(len(vertices)-count, len(vertices))))
    return mesh(name, vertices, faces, material, bevel, parent)


def mesh(name, vertices, faces, material, bevel, parent=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(material)
    if bevel:
        modifier = obj.modifiers.new("Machined edge radius", "BEVEL")
        modifier.width, modifier.segments = bevel, 3
        modifier.harden_normals = True
        modifier = obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
        modifier.keep_sharp = True
    return obj


def plate(name, outline, bottom, top, material, bevel=.028, parent=None, taper=1):
    return poly(name, [[(x,y,bottom) for x,y in outline],
                      [(x*taper,y*taper,top) for x,y in outline]], material, bevel, parent)


def arc(name, inner, outer, start, end, bottom, top, material, parent=None, bevel=.022):
    """A closed annular sector with ends and four independently milled surfaces."""
    n = max(8, round(abs(end-start)*25))
    angles = [start+(end-start)*i/n for i in range(n+1)]
    vertices = [(radius*math.cos(a), radius*math.sin(a), z) for a in angles
                for radius,z in ((inner,bottom),(outer,bottom),(outer,top),(inner,top))]
    faces = [(3,2,1,0), tuple(n*4+i for i in range(4))]
    faces.extend((i*4+j, i*4+(j+1)%4, (i+1)*4+(j+1)%4, (i+1)*4+j)
                 for i in range(n) for j in range(4))
    # Sector winding faces outward.
    return mesh(name, vertices, [tuple(reversed(face)) for face in faces], material, bevel, parent)


def lines(name, paths, width, material, parent=None):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.bevel_depth, data.bevel_resolution = width, 1
    for coordinates in paths:
        spline = data.splines.new("POLY")
        spline.points.add(len(coordinates)-1)
        for point, position in zip(spline.points, coordinates):
            point.co = (*position, 1)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(material)
    return obj


def empty(name, parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def tag(text, pos, size, parent, material):
    data = bpy.data.curves.new(text, "FONT")
    data.body, data.size, data.space_character = text, size, 1.10
    obj = bpy.data.objects.new(text, data)
    bpy.context.collection.objects.link(obj)
    obj.location, obj.parent = pos, parent
    obj.data.materials.append(material)


def pin(name, x,y,z,radius, depth, material, parent=None):
    outline = [(x+radius*math.cos(i*TAU/32),y+radius*math.sin(i*TAU/32)) for i in range(32)]
    return plate(name, outline,z,z+depth,material,.009,parent)


def aimed(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


def area(name, loc, target, energy, color, width, depth):
    light = bpy.data.lights.new(name, "AREA")
    light.shape, light.size, light.size_y = "RECTANGLE", width, depth
    light.energy, light.color = energy, color
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    aimed(obj,target)
    return obj


def build(variant):
    global scene, camera, joints, pulse, key, cyclorama
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    devices = [d for d in prefs.devices if d.type=="OPTIX" and "RTX 5090" in d.name]
    if not devices:
        raise RuntimeError("The requested RTX 5090 OptiX device is absent.")
    for d in prefs.devices:
        d.use = d in devices
    scene.cycles.device = "GPU"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.fps = 24
    scene.render.resolution_x, scene.render.resolution_y = 2560,1600
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (.055,.078,.115,1)
    bg.inputs[1].default_value = .29
    print("RENDER_DEVICE", devices[0].name, "OptiX", flush=True)
    titanium = material("Dark titanium · directional milling",(.18,.215,.237),.88,.28,tooth=.015)
    brass = material("Champagne brass · satin brushing",(.60,.40,.215),.82,.3,tooth=.011)
    shadow = material("Black oxide · shadow joints",(.028,.038,.044),.69,.34,tooth=.016)
    silver = material("Lapped silver rim",(.55,.61,.64),.89,.22,tooth=.003)
    glass = material("Smoky blue optical glass",(.28,.56,.71),0,.19,transmission=.88)
    ceramic = material("Ivory ceramic index",(.78,.78,.70),.12,.32)
    signal = material("Vermilion witness rail",(.81,.032,.014),.25,.29,glow=2.8)
    gauge = material("Amber fibre optic trace",(.72,.24,.048),.38,.33,glow=1.9)
    floor = (material("Comparison cyclorama",(.019,.023,.026),.13,.54,tooth=.027) if MODE=="studies"
             else material("Obsidian basalt table",(.009,.012,.016),.02,.81,tooth=.026))
    cyclorama=plate("Cyclorama", [(-200,-200),(200,-200),(200,200),(-200,200)],-.15,-.13,floor,0)
    spine = [(-3.75,-.55),(-3.02,-1.63),(-1.57,-1.87),(1.78,-1.87),(3.74,-.48),
             (3.74,.3),(2.51,1.59),(1.42,1.85),(-1.65,1.85),(-3.74,.5)]
    if variant == "bridge":
        for y in (-.67,.67):
            outline=[(-4,y-.22),(3.73,y-.22),(4,y+.12),(3.7,y+.23),(-3.72,y+.23),(-4,y+.08)]
            plate("Transverse flybridge",outline,.03,.38,shadow,.065)
            lines("Rail witness edge",[[(-3.75,y,.39),(3.7,y,.39)]],.023,brass)
    elif variant=="vault" or MODE=="studies":
        plate("Forged chassis",spine,.04,.31,shadow,.10)
        plate("Milled chassis crown",spine,.28,.47,titanium,.058,taper=.98)
        lines("Chassis perimeter seam", [[(x*.98,y*.98,.477) for x,y in spine+[spine[0]]]],.012,brass)
    else:
        plate("Blackened base foundation",spine,.04,.19,shadow,.105,taper=.95)
        for side in (-1,1):
            inner = [(-3.63,.12),(-2.5,.46),(-1.46,.49),(0,.48),(1.38,.45),
                     (2.52,.41),(3.63,.17),(3.28,.66),(1.71,1.72),(-1.56,1.72),(-2.94,1.31)]
            shape = [(x,y*side) for x,y in (inner if side==1 else inner[::-1])]
            plate("Split dark titanium chassis",shape,.145,.44,shadow,.056)
            edge = [(-3.35,.29),(-2.6,.88),(-1.35,1.51),(1.48,1.51),(2.70,.68),(3.40,.25)]
            lines("Recessed perimeter inlay", [[(x,y*side,.445) for x,y in edge]],.013,brass)
            for x in (-2.8,-2.62,-2.44,-2.26,2.25,2.43,2.61):
                lines("Machining datum", [[(x,.73*side,.446),(x+.10,.99*side,.446)]],.009,titanium)
            for x in (-1.85,1.68):
                pin("Chassis index stud",x,1.30*side,.43,.065,.024,brass)
        tag("VERIFICATION ASSEMBLY",(-1.25,-1.45,.447),.088,None,ceramic)
        tag("M-495  /  SPECIMEN 03",(1.53,-.9,.447),.071,None,brass)
    for x in (-2.65,2.65):
        for y in (-1,1):
            pin("Elastomer foot",x,y,-.13,.29,.23,shadow)

    # Optical well: four independently machined rings with gaps and an indexed iris.
    for i in range(4):
        a = i*TAU/4
        for name,inner,outer,z0,z1,mat,margin in [
            ("Outer castellated collet",1.17,1.49,.42,.73,titanium,.045),
            ("Brass seal lip",1.075,1.18,.68,.83,brass,.032),
            ("Inner polish",.96,1.075,.55,.73,silver,.018),
        ]:
            arc(name,inner,outer,a+margin,a+TAU/4-margin,z0,z1,mat)
    for i in range(12):
        a=i*TAU/12
        arc("Helicoid iris blade",.33,.93,a+.02,a+.24,.51,.57+i*.002,brass if i%3==0 else titanium)
    pin("Ground objective",0,0,.57,.34,.19,glass)
    pin("Sensor bed",0,0,.465,.55,.038,shadow)
    for i in range(72):
        a=i*TAU/72
        start=1.21 if i%6==0 else 1.275
        lines("Index divot", [[(start*math.cos(a),start*math.sin(a),.743),
                             (1.41*math.cos(a),1.41*math.sin(a),.743)]],.007,
              brass if i%6==0 else shadow)

    angles = {"caliper":[206,116,74,-15],"bridge":[193,143,46,-17],"vault":[217,128,57,-30]}[variant]
    names = ("LENDER","TITLE / ESCROW","HAZARD INSURANCE","COMPLIANCE ARBITER")
    joints = []
    for i,(angle,name) in enumerate(zip(angles,names)):
        mount=empty(name+" axis")
        mount.rotation_euler.z=math.radians(angle)
        slide=empty(name+" independent slide",mount)
        joints.append(slide)
        extension = (3.67,2.7,2.95,3.68)[i]
        spread = (.62,.40,.45,.74)[i]
        if variant=="bridge":
            extension*=1.13
            spread*=.77
        if variant=="vault":
            extension*=.81
            spread*=1.06
        outline=[(1.17,-spread*.25),(1.69,-spread),(extension-.48,-spread),
                 (extension,-spread*.54),(extension,spread*.27),(extension-.52,spread),
                 (1.83,spread*.78),(1.34,spread*.34)]
        z=.60 + (i%3)*.16
        plate(name+" black subframe",outline,.45,z,shadow,.044,slide)
        plate(name+" tapered titanium carrier",outline,z-.02,z+.16,
              brass if variant=="vault" and i%2==0 else titanium,.038,slide)
        for y in (-spread*.55,spread*.47):
            lines("Brushed guide rails", [[(1.62,y*.33,z+.177),(1.97,y,z+.177),
                  (extension-.64,y,z+.177),(extension-.24,y*.56,z+.177)]], .031, brass,slide)
        for r in range(11):
            x=extension-.59-r*.071
            if x > 1.95:
                lines("Milled cooling registers", [[(x,-spread*.55,z+.17),(x,-spread*.80,z+.17)]],
                      .013,shadow,slide)
        # Diamond windows with a layered optical insert and nested prism louvers.
        px=1.93
        window=[(px-.28,0),(px+.03,-spread*.44),(extension-.59,-spread*.31),
                (extension-.38,0),(extension-.70,spread*.37),(px+.08,spread*.42)]
        plate(name+" optical rebate",window,z+.161,z+.21,shadow,.025,slide)
        plate(name+" laminated window",window,z+.208,z+.31,glass,.026,slide,taper=.98)
        signal_material = signal if i==3 else gauge
        lines("Visible input pathway", [[(1.20,0,z+.18),(1.63,0,z+.18),(1.96,0,z+.232),
              (extension-.48,0,z+.232)]],.025,signal_material,slide)
        for idx in range(7):
            x=px+.20+idx*max(.046,(extension-px-.72)/7)
            lines("Prism boundary", [[(x,-spread*.19,z+.235),(x+.095,spread*.15,z+.235)]],
                  .010,silver,slide)
        for x,y in ((extension-.2,-spread*.23),(1.80,spread*.58)):
            pin("Recessed hex fastener",x,y,z+.14,.057,.045,silver,slide)
            lines("Fastener slot", [[(x-.034,y,z+.191),(x+.035,y,z+.191)]],.008,shadow,slide)
        engraving=[]
        for row in range(6):
            engraving.append([(2.06+k*.015, spread*.70+(row-2.5)*.012 +
                .025*math.sin(k*.26+row*.38), z+.163) for k in range(27)])
        lines("Burin-wave engraving",engraving,.0038,silver,slide)
        tag(f"0{i+1} / {name}",(max(1.86,extension-1.38),-spread*.74,z+.174),
            .071 if spread>.52 else .054,slide,ceramic)
        if variant=="vault":
            # High brass hood changes the silhouette and occludes the upper optics.
            arc("Vault baffle",1.49,1.66,-.30,.31,z+.16,z+.67,brass,slide)
        if variant=="bridge":
            for offset in (-.29,.29):
                lines("Cantilever tension rail", [[(1.57,offset,z+.2),(2.4,offset,z+.67),
                    (extension,offset,z+.23)]], .045, silver,slide)

    # Stationary fork and red knife-stop live on the arbiter axis. The carrier never touches them.
    boundary=empty("Stationary policy fork")
    boundary.rotation_euler.z=math.radians(angles[-1])
    for y in (-.28,.28):
        outline=[(1.05,y-.07),(1.55,y-.08),(1.60,y+.02),(1.46,y+.08),(1.05,y+.07)]
        plate("Fixed receiver jaw",outline,.46,.78,brass,.025,boundary)
    pulse=lines("Signal red physical gate", [[(1.50,-.31,.78),(1.50,-.31,1.07),
               (1.50,.31,1.07),(1.50,.31,.78)]],.028,signal,boundary)
    tag("HOLD",(1.25,-.18,.79),.105,boundary,ceramic)
    key=area("Wide pale overhead reflection",(-3,-1,7),(0,0,0),1900,(1,.85,.70),7,2.5)
    edge_energy, edge_color = (1450,(.55,.72,1)) if MODE=="studies" else (1150,(.45,.66,1))
    area("Cool edge strip",(2,5,3),(0,0,.4),edge_energy,edge_color,6,.8)
    area("Low neutral front bounce",(4,-5,2),(0,0,.3),740,(.91,.95,1),5,1.4)
    rim_energy, rim_color = (800,(1,.55,.31)) if MODE=="studies" else (900,(1,.58,.32))
    area("Warm opposing reveal",(-6,3,2),(0,0,.8),rim_energy,rim_color,5,.65)
    area("Narrow rim grazing light",(.5,.5,7),(0,0,0),520,(.89,.93,1),.9,6)
    cam = bpy.data.cameras.new("Closing Engine camera")
    camera = bpy.data.objects.new("Shot camera",cam)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera


ASSEMBLED = (0,0,0,.67)
OPEN = (2.15,1.65,1.75,2.48)
HERO = (7.35,-10,9.7)
TARGET = (0,0,.46)
INTRO = [
    # second, camera, focus, focal length, travel of each radial carriage, overhead energy
    (0, (2.96,-3.92,1.7),(1.88,-.47,.87),53,OPEN,770),
    (.9, (3.87,-4.96,2.94),(1.15,-.23,.64),47,OPEN,1230),
    (1.62, (6.4,-8.25,7.04),(.22,0,.57),36,(1.04,.82,.80,1.56),1780),
    (2.2, (6.64,-8.41,7.84),(.28,-.14,.56),38,(0,0,0,.93),1900),
    (2.76, (4.63,-6.81,5.8),(.62,-.09,.71),42,(0,0,0,.61),2100),
    (3.38, (4.91,-7.0,6.2),(.53,-.10,.68),41,ASSEMBLED,1970),
    (4.8, HERO,TARGET,39,ASSEMBLED,1900),
    (5, HERO,TARGET,39,ASSEMBLED,1900),
]
SCROLL = [
    (0,HERO,TARGET,39,ASSEMBLED,1900),
    (.28,(5.5,-10.9,11.2),TARGET,36,(.65,.44,.67,1.24),1950),
    (.66,(1.35,-8.7,14.5),TARGET,38,(1.72,1.26,1.56,2.05),2160),
    (1,(-1.35,-7,15.8),TARGET,39,OPEN,2260),
]


def mix(a,b,t):
    if isinstance(a,tuple):
        return tuple(mix(x,y,t) for x,y in zip(a,b))
    return a+(b-a)*t


def state(seconds, stations):
    for a,b in zip(stations,stations[1:]):
        if seconds <= b[0]:
            t=max(0,(seconds-a[0])/(b[0]-a[0]))
            t=t*t*(3-2*t)
            return [mix(x,y,t) for x,y in zip(a[1:],b[1:])]
    return stations[-1][1:]


def pose(values):
    pos,target,lens,travel,energy=values
    camera.location, camera.data.lens=pos,lens
    aimed(camera,target)
    for obj, distance in zip(joints,travel):
        obj.location.x=distance
    key.data.energy=energy


def still(path, ext="PNG"):
    scene.render.image_settings.media_type="IMAGE"
    scene.render.image_settings.file_format=ext
    scene.render.image_settings.quality=95
    scene.render.filepath=str(MEDIA/path)
    bpy.ops.render.render(write_still=True)


if MODE=="studies":
    for variant in ("bridge","vault","caliper"):
        build(variant)
        scene.render.resolution_percentage=68
        pose((HERO,TARGET,40,ASSEMBLED,1900))
        still(f"silhouette-{variant}.png")
else:
    build("caliper")
    pose(state(5,INTRO))
    if MODE=="preview":
        still("hero.png")
        pose(state(0,INTRO))
        still("macro.png")
    elif MODE=="film":
        still("hero.png")
        scene.render.film_transparent=True
        cyclorama.visible_camera=False
        scene.render.image_settings.color_mode="RGBA"
        still("hero-occluder.png")
        scene.render.image_settings.color_mode="RGB"
        scene.render.film_transparent=False
        cyclorama.visible_camera=True
        for i,seconds in enumerate((0,.9,1.85,2.76,3.88,4.8), 1):
            pose(state(seconds,INTRO))
            still(f"story-{i:02}.png")
        for frame in range(1,121):
            pose(state((frame-1)/24,INTRO))
            camera.keyframe_insert("location",frame=frame)
            camera.keyframe_insert("rotation_euler",frame=frame)
            camera.data.keyframe_insert("lens",frame=frame)
            for obj in joints:
                obj.keyframe_insert("location",frame=frame)
            key.data.keyframe_insert("energy",frame=frame)
        scene.frame_start,scene.frame_end=1,120
        scene.frame_set(120)
        scene.render.resolution_x,scene.render.resolution_y=2560,1600
        scene.cycles.samples=48
        scene.render.image_settings.media_type="VIDEO"
        scene.render.image_settings.file_format="FFMPEG"
        scene.render.ffmpeg.format="MPEG4"
        scene.render.ffmpeg.codec="H264"
        scene.render.ffmpeg.constant_rate_factor="HIGH"
        scene.render.filepath=str(MEDIA/"opening")
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"closing-engine.blend"))
        bpy.ops.render.render(animation=True)
    elif MODE in {"scroll","anchors"}:
        scene.render.resolution_x,scene.render.resolution_y=1920,1200
        scene.cycles.samples=48
        stations=[]
        for frame in range(41):
            pose(state(frame/40,SCROLL))
            bpy.context.view_layer.update()
            points=[]
            for joint, local_x in zip(joints, (2.72,2.14,2.28,2.80)):
                point = world_to_camera_view(scene,camera,joint.matrix_world @ Vector((local_x,0,1.16)))
                points.append([round(point.x,5),round(1-point.y,5)])
            stations.append(points)
            name=f"section-{frame:02}.webp"
            if MODE=="scroll" and not (MEDIA/name).is_file():
                still(name,"WEBP")
        rows = ",\n".join("  "+json.dumps(points) for points in stations)
        (ROOT/"anchors.js").write_text(f"window.engineAnchors = [\n{rows}\n];\n",
                                       encoding="utf-8", newline="\n")
