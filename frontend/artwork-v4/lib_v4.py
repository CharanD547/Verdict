"""Shared Cycles RTX 5090 OptiX, PBR texture, HDRI, and precision geometry utilities for Mortgage Artwork V4."""
import math
import os
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

ASSETS_ROOT = Path(__file__).resolve().parent / "assets-cc0"
TAU = math.tau


def link_bundled_images(scene_path):
    """Externalize only packed images byte-identical to checked-in assets."""
    scene_dir = Path(scene_path).resolve().parent
    root = ASSETS_ROOT.resolve()
    linked = []
    for image in bpy.data.images:
        if image.source != "FILE" or len(image.packed_files) != 1:
            continue
        packed = image.packed_files[0]
        source = Path(bpy.path.abspath(packed.filepath)).resolve()
        if not source.is_relative_to(root) or not source.is_file():
            continue
        if source.read_bytes() != packed.packed_file.data:
            continue
        image.unpack(method="REMOVE")
        image.filepath = "//" + Path(os.path.relpath(source, scene_dir)).as_posix()
        linked.append(image.name)
    return linked


def init_cycles_optix(samples=128, max_bounces=10, exposure=0.0, look="AgX - Medium High Contrast"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    devices = [d for d in prefs.devices if d.type == "OPTIX" and "RTX 5090" in d.name]
    if not devices:
        devices = [d for d in prefs.devices if d.type == "OPTIX"]
    if not devices:
        raise RuntimeError("No OptiX GPU device available")
    for d in prefs.devices:
        d.use = d in devices
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPTIX"
    scene.cycles.max_bounces = max_bounces
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 10
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 8.0
    scene.render.fps = 24
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = look
    scene.view_settings.exposure = exposure
    return scene, devices[0].name


def setup_hdri_world(scene, exr_path, strength=1.0, rotation_deg=0.0, bg_tint=None):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength

    tex = nt.nodes.new("ShaderNodeTexEnvironment")
    tex.image = bpy.data.images.load(str(exr_path), check_existing=True)

    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rotation_deg))
    coord = nt.nodes.new("ShaderNodeTexCoord")

    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], bg.inputs["Color"])

    if bg_tint is not None:
        # Use HDRI for glossy/diffuse reflections, and subtle tinted void for camera rays
        cam_bg = nt.nodes.new("ShaderNodeBackground")
        cam_bg.inputs["Color"].default_value = (*bg_tint, 1.0)
        cam_bg.inputs["Strength"].default_value = 1.0
        light_path = nt.nodes.new("ShaderNodeLightPath")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(light_path.outputs["Is Camera Ray"], mix.inputs["Fac"])
        nt.links.new(bg.outputs["Background"], mix.inputs[1])
        nt.links.new(cam_bg.outputs["Background"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    else:
        nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    return world


def _find_map(folder, suffixes):
    folder = Path(folder)
    for f in sorted(folder.iterdir()):
        low = f.name.lower()
        if any(low.endswith(s.lower()) for s in suffixes):
            return f
    return None


def load_pbr_material(
    name,
    folder,
    *,
    scale=1.0,
    tint=(1.0, 1.0, 1.0),
    tint_mix=0.0,
    metallic_override=None,
    roughness_bias=0.0,
    roughness_mult=1.0,
    normal_strength=0.45,
    coat_weight=0.0,
    coat_roughness=0.15,
    anisotropic=0.0,
    box_mapping=True,
):
    """Build a Cycles PBR material from downloaded CC0 Poly Haven or ambientCG 2K textures."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    src_out = coord.outputs["Object"] if box_mapping else coord.outputs["UV"]
    nt.links.new(src_out, mapping.inputs["Vector"])

    def add_tex(path, colorspace="Non-Color"):
        img = bpy.data.images.load(str(path), check_existing=True)
        img.colorspace_settings.name = colorspace
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        if box_mapping:
            node.projection = "BOX"
            node.projection_blend = 0.25
        nt.links.new(mapping.outputs["Vector"], node.inputs["Vector"])
        return node

    col_path = _find_map(folder, ["_Color.jpg", "_diff_2k.jpg", "_diff_1k.jpg", "_Color.png"])
    ao_path = _find_map(folder, ["_AmbientOcclusion.jpg", "_ao_2k.jpg"])
    rough_path = _find_map(folder, ["_Roughness.jpg", "_rough_2k.jpg"])
    metal_path = _find_map(folder, ["_Metalness.jpg"])
    norm_path = _find_map(folder, ["_NormalGL.jpg", "_nor_gl_2k.jpg"])

    if col_path:
        col_node = add_tex(col_path, "sRGB")
        last_col = col_node.outputs["Color"]
        if ao_path:
            ao_node = add_tex(ao_path, "Non-Color")
            ao_mix = nt.nodes.new("ShaderNodeMix")
            ao_mix.data_type = "RGBA"
            ao_mix.blend_type = "MULTIPLY"
            ao_mix.inputs["Factor"].default_value = 0.55
            nt.links.new(last_col, ao_mix.inputs[6])
            nt.links.new(ao_node.outputs["Color"], ao_mix.inputs[7])
            last_col = ao_mix.outputs[2]
        if tint_mix > 0:
            t_mix = nt.nodes.new("ShaderNodeMix")
            t_mix.data_type = "RGBA"
            t_mix.blend_type = "MULTIPLY" if tint_mix < 1.0 else "MIX"
            t_mix.inputs["Factor"].default_value = tint_mix
            nt.links.new(last_col, t_mix.inputs[6])
            t_mix.inputs[7].default_value = (*tint, 1.0)
            last_col = t_mix.outputs[2]
        nt.links.new(last_col, bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*tint, 1.0)

    if rough_path:
        r_node = add_tex(rough_path, "Non-Color")
        math_m = nt.nodes.new("ShaderNodeMath")
        math_m.operation = "MULTIPLY_ADD"
        math_m.use_clamp = True
        nt.links.new(r_node.outputs["Color"], math_m.inputs[0])
        math_m.inputs[1].default_value = roughness_mult
        math_m.inputs[2].default_value = roughness_bias
        nt.links.new(math_m.outputs["Value"], bsdf.inputs["Roughness"])

    if metallic_override is not None:
        bsdf.inputs["Metallic"].default_value = metallic_override
    elif metal_path:
        m_node = add_tex(metal_path, "Non-Color")
        nt.links.new(m_node.outputs["Color"], bsdf.inputs["Metallic"])

    if norm_path:
        n_node = add_tex(norm_path, "Non-Color")
        bump = nt.nodes.new("ShaderNodeNormalMap")
        bump.inputs["Strength"].default_value = normal_strength
        nt.links.new(n_node.outputs["Color"], bump.inputs["Color"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = anisotropic
    return mat


def make_optical_glass(name, tint=(0.94, 0.98, 1.0), ior=1.52, roughness=0.015, coat=0.35, spec_level=0.5):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = ior
    bsdf.inputs["Transmission Weight"].default_value = 0.96
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.02
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = spec_level
    return mat


def make_ar_crystal(name, tint=(0.94, 0.98, 1.0), ior=1.77, roughness=0.02):
    """Anti-reflective exhibition watch crystal: subtle 6-18% specular sheen, crystal-clear at all hero angles."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    trans.inputs["Color"].default_value = (*tint, 1.0)
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    gloss.inputs["Roughness"].default_value = roughness
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.16
    scale = nt.nodes.new("ShaderNodeMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = 0.22
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lw.outputs["Facing"], scale.inputs[0])
    nt.links.new(scale.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
    nt.links.new(gloss.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def create_seamless_floor(name, folder, *, scale=0.35, tint=(0.014, 0.017, 0.022), roughness_bias=-0.08, normal_strength=0.16, inner_r=5.0, outer_r=18.0, bg_rgb=(0.008, 0.010, 0.014)):
    """Create a large studio floor whose PBR surface fades radially into a matte void color to eliminate horizon edges."""
    mat = load_pbr_material(
        name + "_Mat",
        folder,
        scale=scale,
        tint=tint,
        tint_mix=1.0,
        roughness_bias=roughness_bias,
        roughness_mult=0.75,
        normal_strength=normal_strength,
    )
    nt = mat.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    # Mix PBR Principled BSDF into pure emission-zero matte void background beyond outer_r
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(coord.outputs["Object"], sep.inputs["Vector"])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["X"], comb.inputs["X"])
    nt.links.new(sep.outputs["Y"], comb.inputs["Y"])
    vlen = nt.nodes.new("ShaderNodeVectorMath")
    vlen.operation = "LENGTH"
    nt.links.new(comb.outputs["Vector"], vlen.inputs[0])

    mrange = nt.nodes.new("ShaderNodeMapRange")
    mrange.clamp = True
    mrange.interpolation_type = "SMOOTHSTEP"
    mrange.inputs["From Min"].default_value = inner_r
    mrange.inputs["From Max"].default_value = outer_r
    nt.links.new(vlen.outputs["Value"], mrange.inputs["Value"])

    void_bsdf = nt.nodes.new("ShaderNodeBsdfDiffuse")
    void_bsdf.inputs["Color"].default_value = (*bg_rgb, 1.0)
    void_bsdf.inputs["Roughness"].default_value = 1.0

    mix_s = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(mrange.outputs["Result"], mix_s.inputs["Fac"])
    nt.links.new(bsdf.outputs["BSDF"], mix_s.inputs[1])
    nt.links.new(void_bsdf.outputs["BSDF"], mix_s.inputs[2])
    nt.links.new(mix_s.outputs["Shader"], out.inputs["Surface"])

    return create_box(name, (120.0, 120.0, 0.2), (0, 0, -0.10), mat, bevel_w=0.0)


def make_frosted_glass(name, tint=(0.86, 0.92, 0.96), ior=1.51, roughness=0.14):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = ior
    bsdf.inputs["Transmission Weight"].default_value = 0.90
    bsdf.inputs["Coat Weight"].default_value = 0.25
    bsdf.inputs["Coat Roughness"].default_value = 0.04
    return mat


def make_emissive_signal(name, color=(0.88, 0.14, 0.09), strength=3.5, metal=0.15, rough=0.2):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def make_anodized_metal(name, color, rough=0.22, metal=0.95, coat=0.15, aniso=0.35):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.08
    if "Anisotropic" in bsdf.inputs:
        bsdf.inputs["Anisotropic"].default_value = aniso
    return mat


def add_bevel(obj, width=0.008, segments=3, weighted=True):
    mod = obj.modifiers.new("Chamfer", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(28)
    mod.harden_normals = weighted
    if weighted:
        wn = obj.modifiers.new("WeightedNormals", "WEIGHTED_NORMAL")
        wn.keep_sharp = True
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def pivot(name, loc=(0, 0, 0), rot_deg=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    return obj


def create_box(name, size, loc, mat, parent=None, bevel_w=0.006, segs=3):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if parent:
        obj.parent = parent
    obj.data.materials.append(mat)
    if bevel_w > 0:
        add_bevel(obj, bevel_w, segs)
    return obj


def create_cylinder(name, radius, depth, loc, mat, parent=None, verts=64, bevel_w=0.004, rot_deg=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    if parent:
        obj.parent = parent
    obj.data.materials.append(mat)
    if bevel_w > 0:
        add_bevel(obj, bevel_w, 2)
    return obj


def create_lathe(name, profile_rz, loc, mat, parent=None, segments=96):
    verts = []
    for r, z in profile_rz:
        for i in range(segments):
            a = TAU * i / segments
            verts.append((r * math.cos(a), r * math.sin(a), z))
    faces = []
    n = len(profile_rz)
    for s in range(n - 1):
        a = s * segments
        b = (s + 1) * segments
        for i in range(segments):
            j = (i + 1) % segments
            faces.append((a + i, a + j, b + j, b + i))
    # Cap bottom & top if radius > 0.001
    if profile_rz[0][0] > 0.001:
        faces.append(tuple(range(segments - 1, -1, -1)))
    if profile_rz[-1][0] > 0.001:
        top_start = (n - 1) * segments
        faces.append(tuple(range(top_start, top_start + segments)))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.parent = parent
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def create_gear(name, teeth, r_inner, r_root, r_tip, thickness, loc, mat, parent=None, bevel_w=0.002):
    """Build a crisp involute-inspired precision mechanical gear ring."""
    pts_per_tooth = 4
    n = teeth * pts_per_tooth
    outer_pts = []
    for t in range(teeth):
        a0 = TAU * t / teeth
        da = TAU / teeth
        outer_pts.append((r_root * math.cos(a0), r_root * math.sin(a0)))
        outer_pts.append((r_tip * math.cos(a0 + da * 0.18), r_tip * math.sin(a0 + da * 0.18)))
        outer_pts.append((r_tip * math.cos(a0 + da * 0.44), r_tip * math.sin(a0 + da * 0.44)))
        outer_pts.append((r_root * math.cos(a0 + da * 0.62), r_root * math.sin(a0 + da * 0.62)))

    inner_pts = [(r_inner * math.cos(TAU * i / n), r_inner * math.sin(TAU * i / n)) for i in range(n)]
    hz = thickness * 0.5
    verts = []
    for x, y in outer_pts:
        verts.append((x, y, -hz))
    for x, y in outer_pts:
        verts.append((x, y, hz))
    for x, y in inner_pts:
        verts.append((x, y, -hz))
    for x, y in inner_pts:
        verts.append((x, y, hz))

    faces = []
    for i in range(n):
        j = (i + 1) % n
        # Outer rim, inner rim, top, bottom
        faces.append((i, j, n + j, n + i))
        faces.append((2 * n + j, 2 * n + i, 3 * n + i, 3 * n + j))
        faces.append((n + i, n + j, 3 * n + j, 3 * n + i))
        faces.append((2 * n + i, 2 * n + j, j, i))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.parent = parent
    obj.data.materials.append(mat)
    if bevel_w > 0:
        add_bevel(obj, bevel_w, 2)
    return obj


def import_gltf_model(model_id, name, loc=(0, 0, 0), rot_deg=(0, 0, 0), scale=1.0, parent=None):
    folder = ASSETS_ROOT / "polyhaven" / "models" / model_id
    gltf_path = next(folder.glob("*.gltf"))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(gltf_path))
    imported = list(set(bpy.data.objects) - before)
    root = pivot(name, loc=loc, rot_deg=rot_deg, parent=parent)
    root.scale = (scale, scale, scale)
    for obj in imported:
        if obj.parent is None or obj.parent not in imported:
            obj.parent = root
    return root


def add_area_light(name, loc, target, energy, color=(1.0, 1.0, 1.0), size_x=2.0, size_y=1.0, spread_deg=180.0):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size = size_x
    ld.size_y = size_y
    ld.energy = energy
    ld.color = color
    ld.spread = math.radians(spread_deg)
    obj = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return obj


def add_camera(name, loc, target, lens_mm=50.0, fstop=4.0, focus_dist=None, focus_obj=None, shift_x=0.0, shift_y=0.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens_mm
    cd.sensor_width = 36.0
    cd.shift_x = shift_x
    cd.shift_y = shift_y
    if focus_obj is not None:
        cd.dof.use_dof = True
        cd.dof.focus_object = focus_obj
        cd.dof.aperture_fstop = fstop
    elif focus_dist is not None:
        cd.dof.use_dof = True
        cd.dof.focus_distance = focus_dist
        cd.dof.aperture_fstop = fstop
    cam = bpy.data.objects.new(name, cd)
    bpy.context.collection.objects.link(cam)
    cam.location = loc
    tgt = bpy.data.objects.new(name + "_Target", None)
    bpy.context.collection.objects.link(tgt)
    tgt.location = target
    con = cam.constraints.new("TRACK_TO")
    con.target = tgt
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    return cam, tgt


def render_still(scene, cam, filepath, res_x, res_y, samples=None, transparent_bg=False):
    scene.camera = cam
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent_bg
    if samples is not None:
        scene.cycles.samples = samples
    scene.render.filepath = str(filepath)
    bpy.ops.render.render(write_still=True)
