"""
crea_tela.py — Costruisce la scena "tela d'artista" e renderizza gli asset per il web.

Uso (dalla cartella tela-hero):
    /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/crea_tela.py
Opzioni (dopo "--"):
    --solo-anteprime     renderizza solo le 3 varianti di luce in bassa risoluzione
    --veloce             render finale con pochi campioni (per prove)

Output:
    blender/anteprime/luce_A|B|C.jpg   confronto varianti di luce
    blender/tela.blend                  scena salvata
    blender/render/tela-desktop|mobile-master.png   render a piena qualità
    web/assets/tela-desktop.jpg/.webp (+ -1920), tela-mobile.jpg/.webp
    web/assets/tela-normal.png (+ -2048), tela-height.png (+ -2048), versioni mobile
    (le versioni ridotte sono create da ottimizza_asset.py)
"""
import bpy, math, os, sys

# ---------------------------------------------------------------- percorsi
QUI = os.path.dirname(os.path.abspath(__file__))
RADICE = os.path.dirname(QUI)
TEX = os.path.join(QUI, "textures")
ANTEPRIME = os.path.join(QUI, "anteprime")
MASTER = os.path.join(QUI, "render")         # render a piena qualità (PNG)
ASSETS = os.path.join(RADICE, "web", "assets")
os.makedirs(ANTEPRIME, exist_ok=True)
os.makedirs(MASTER, exist_ok=True)
os.makedirs(ASSETS, exist_ok=True)

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SOLO_ANTEPRIME = "--solo-anteprime" in ARGV
VELOCE = "--veloce" in ARGV

# ---------------------------------------------------------------- parametri principali
LARGHEZZA_VISTA = 0.42        # metri di tela inquadrati in orizzontale (desktop)
RIPETIZIONI_PER_METRO = 5.0   # quante volte si ripete la texture di lino per metro (scala trama)
RILIEVO = 0.00070             # ampiezza displacement in metri (~0.2 mm, come una tela vera)
BIANCO_GESSO = (0.80, 0.775, 0.735)  # colore lineare del primer: bianco caldo, non puro
VARIANTE_SCELTA = "B"         # variante di luce usata per il render finale
CAMPIONI = 24 if VELOCE else 160

# Varianti di luce: elevazione key (gradi sul piano), potenza key, potenza fill
VARIANTI = {
    "A": dict(elev=25, key=85, fill=9),
    "B": dict(elev=18, key=110, fill=10),
    "C": dict(elev=12, key=150, fill=11),
}

# ---------------------------------------------------------------- scena pulita
bpy.ops.wm.read_factory_settings(use_empty=True)
scena = bpy.context.scene
scena.render.engine = "CYCLES"
scena.cycles.device = "GPU"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
except Exception as e:  # nessuna GPU: si usa la CPU
    print("GPU non disponibile:", e)
    scena.cycles.device = "CPU"
scena.cycles.use_denoising = True
scena.cycles.dicing_rate = 1.0           # 1 micro-poligono per pixel (displacement adattivo)
scena.view_settings.view_transform = "AgX"
scena.view_settings.look = "None"
scena.world = bpy.data.worlds.new("Studio")
scena.world.use_nodes = True
sfondo = scena.world.node_tree.nodes["Background"]
sfondo.inputs["Color"].default_value = (0.9, 0.9, 0.92, 1)
sfondo.inputs["Strength"].default_value = 0.015  # "HDRI" da studio quasi spento: non appiattisce

# ---------------------------------------------------------------- geometria
# Piano più grande dell'inquadratura: i bordi del telaio non si vedono mai.
bpy.ops.mesh.primitive_plane_add(size=1)
tela = bpy.context.object
tela.name = "Tela"
tela.scale = (0.75, 0.75, 1)
bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.subdivide(number_cuts=20)
bpy.ops.object.mode_set(mode="OBJECT")
sub = tela.modifiers.new("Suddivisione", "SUBSURF")
sub.subdivision_type = "SIMPLE"
sub.levels = 1
sub.render_levels = 6
if hasattr(sub, "use_adaptive_subdivision"):
    sub.use_adaptive_subdivision = True   # displacement reale, densità legata ai pixel
    if hasattr(sub, "adaptive_pixel_size"):
        sub.adaptive_pixel_size = 1.0

# ---------------------------------------------------------------- materiale
mat = bpy.data.materials.new("Tela_primer")
mat.use_nodes = True
mat.displacement_method = "BOTH"   # displacement vero + bump per i dettagli sotto il pixel
nt = mat.node_tree
N, L = nt.nodes, nt.links
N.clear()

def nodo(tipo, x, y, **kw):
    n = N.new(tipo); n.location = (x, y)
    for k, v in kw.items():
        setattr(n, k, v)
    return n

def immagine(nome, colore, x, y):
    n = nodo("ShaderNodeTexImage", x, y)
    n.image = bpy.data.images.load(os.path.join(TEX, nome))
    n.image.colorspace_settings.name = "sRGB" if colore else "Non-Color"
    n.interpolation = "Cubic"
    return n

coord = nodo("ShaderNodeTexCoord", -1600, 0)
mappa = nodo("ShaderNodeMapping", -1400, 0)
s = RIPETIZIONI_PER_METRO
mappa.inputs["Scale"].default_value = (s, s, s)
mappa.inputs["Rotation"].default_value = (0, 0, math.radians(0.6))  # trama non perfettamente dritta
L.new(coord.outputs["Object"], mappa.inputs["Vector"])

t_diff = immagine("rough_linen_diff_4k.png", True, -1100, 300)
t_disp = immagine("rough_linen_disp_4k.png", False, -1100, -200)
t_rough = immagine("rough_linen_rough_4k.png", False, -1100, 50)
for t in (t_diff, t_disp, t_rough):
    L.new(mappa.outputs["Vector"], t.inputs["Vector"])

# Irregolarità del filo: rumore allungato lungo ordito e trama (fili più grossi/sottili)
def rumore_filo(x, y, stretch, scala):
    m = nodo("ShaderNodeMapping", x - 200, y)
    m.inputs["Scale"].default_value = stretch
    L.new(coord.outputs["Object"], m.inputs["Vector"])
    n = nodo("ShaderNodeTexNoise", x, y)
    n.inputs["Scale"].default_value = scala
    n.inputs["Detail"].default_value = 2
    L.new(m.outputs["Vector"], n.inputs["Vector"])
    return n

slub_x = rumore_filo(-1100, -500, (1, 60, 1), 25)
slub_y = rumore_filo(-1100, -700, (60, 1, 1), 25)

# Nodini: pochi puntini sparsi (Voronoi, solo i punti più vicini al centro cella)
vor = nodo("ShaderNodeTexVoronoi", -1100, -900)
vor.inputs["Scale"].default_value = 70
nod_ramp = nodo("ShaderNodeMapRange", -900, -900)
nod_ramp.inputs["From Min"].default_value = 0.06
nod_ramp.inputs["From Max"].default_value = 0.0
L.new(coord.outputs["Object"], vor.inputs["Vector"])
L.new(vor.outputs["Distance"], nod_ramp.inputs["Value"])

# Altezza finale = lino (ammorbidito dal gesso) + irregolarità + nodini
gesso = nodo("ShaderNodeMath", -850, -200, operation="POWER")
gesso.inputs[1].default_value = 0.85
L.new(t_disp.outputs["Color"], gesso.inputs[0])

def somma_pesata(a, b, peso, x, y):
    m = nodo("ShaderNodeMath", x, y, operation="MULTIPLY_ADD")
    L.new(b, m.inputs[0]); m.inputs[1].default_value = peso; L.new(a, m.inputs[2])
    return m.outputs[0]

h = somma_pesata(gesso.outputs[0], slub_x.outputs["Fac"], 0.10, -650, -300)
h = somma_pesata(h, slub_y.outputs["Fac"], 0.10, -500, -350)
h = somma_pesata(h, nod_ramp.outputs[0], 0.5, -350, -400)

disp = nodo("ShaderNodeDisplacement", 100, -400)
disp.inputs["Midlevel"].default_value = 0.6
disp.inputs["Scale"].default_value = RILIEVO
L.new(h, disp.inputs["Height"])

# Colore: bianco gesso, con lieve memoria del colore del lino (desaturato) e tono non uniforme
desat = nodo("ShaderNodeHueSaturation", -800, 300)
desat.inputs["Saturation"].default_value = 0.0
L.new(t_diff.outputs["Color"], desat.inputs["Color"])
contrasto = nodo("ShaderNodeMapRange", -600, 300)   # luminanza lino → 0.93..1.0
contrasto.inputs["To Min"].default_value = 0.93
contrasto.inputs["To Max"].default_value = 1.0
L.new(desat.outputs["Color"], contrasto.inputs["Value"])

macchie = nodo("ShaderNodeTexNoise", -800, 550)   # variazione di tono a grande scala
macchie.inputs["Scale"].default_value = 4
macchie.inputs["Detail"].default_value = 3
L.new(coord.outputs["Object"], macchie.inputs["Vector"])
tono = nodo("ShaderNodeMapRange", -600, 550)
tono.inputs["To Min"].default_value = 0.965
tono.inputs["To Max"].default_value = 1.01
L.new(macchie.outputs["Fac"], tono.inputs["Value"])

base = nodo("ShaderNodeRGB", -600, 750)
base.outputs[0].default_value = (*BIANCO_GESSO, 1)
mix1 = nodo("ShaderNodeMix", -350, 500, data_type="RGBA", blend_type="MULTIPLY")
mix1.inputs["Factor"].default_value = 1
L.new(base.outputs[0], mix1.inputs["A"]); L.new(contrasto.outputs[0], mix1.inputs["B"])
mix2 = nodo("ShaderNodeMix", -150, 500, data_type="RGBA", blend_type="MULTIPLY")
mix2.inputs["Factor"].default_value = 1
L.new(mix1.outputs["Result"], mix2.inputs["A"]); L.new(tono.outputs[0], mix2.inputs["B"])

rough = nodo("ShaderNodeMapRange", -600, 50)   # opaco: roughness 0.85..0.97
rough.inputs["To Min"].default_value = 0.85
rough.inputs["To Max"].default_value = 0.97
L.new(t_rough.outputs["Color"], rough.inputs["Value"])

bsdf = nodo("ShaderNodeBsdfPrincipled", 150, 300)
bsdf.inputs["Specular IOR Level"].default_value = 0.25
L.new(mix2.outputs["Result"], bsdf.inputs["Base Color"])
L.new(rough.outputs[0], bsdf.inputs["Roughness"])
uscita = nodo("ShaderNodeOutputMaterial", 450, 200)
L.new(bsdf.outputs[0], uscita.inputs["Surface"])
L.new(disp.outputs[0], uscita.inputs["Displacement"])
tela.data.materials.append(mat)

# ---------------------------------------------------------------- materiale "dati" (normal/height)
# Stessa mappatura e stessa altezza, ma emette i dati come colore: perfettamente allineato al render.
mat_dati = mat.copy()
mat_dati.name = "Tela_dati"
mat_dati.displacement_method = "BUMP"
nd = mat_dati.node_tree
out_d = [n for n in nd.nodes if n.type == "OUTPUT_MATERIAL"][0]
disp_d = [n for n in nd.nodes if n.type == "DISPLACEMENT"][0]
altezza_d = disp_d.inputs["Height"].links[0].from_socket
bump = nd.nodes.new("ShaderNodeBump")
bump.inputs["Distance"].default_value = RILIEVO
bump.inputs["Strength"].default_value = 1.0
nd.links.new(altezza_d, bump.inputs["Height"])
# normale (x,y,z in [-1,1]) → colore [0,1]
codifica = nd.nodes.new("ShaderNodeVectorMath"); codifica.operation = "MULTIPLY_ADD"
codifica.inputs[1].default_value = (0.5, 0.5, 0.5)
codifica.inputs[2].default_value = (0.5, 0.5, 0.5)
nd.links.new(bump.outputs["Normal"], codifica.inputs[0])
# altezza → [0,1] (taratura sui valori tipici della texture)
h_norm = nd.nodes.new("ShaderNodeMapRange")
h_norm.inputs["From Min"].default_value = 0.15
h_norm.inputs["From Max"].default_value = 1.05
nd.links.new(altezza_d, h_norm.inputs["Value"])
emiss = nd.nodes.new("ShaderNodeEmission")
for l in list(out_d.inputs["Surface"].links) + list(out_d.inputs["Displacement"].links):
    nd.links.remove(l)
nd.links.new(emiss.outputs[0], out_d.inputs["Surface"])

def dati(modo):
    for l in list(emiss.inputs["Color"].links):
        nd.links.remove(l)
    src = codifica.outputs[0] if modo == "normal" else h_norm.outputs[0]
    nd.links.new(src, emiss.inputs["Color"])

# ---------------------------------------------------------------- luci
def crea_luci(var):
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    v = VARIANTI[var]
    # Key: area grande e morbida, radente da sinistra-alto (azimut ~150° = alto-sinistra)
    dist = 0.9
    az = math.radians(150)
    el = math.radians(v["elev"])
    pos = (dist * math.cos(el) * math.cos(az), dist * math.cos(el) * math.sin(az), dist * math.sin(el))
    key = bpy.data.lights.new("Key", "AREA")
    key.shape = "RECTANGLE"; key.size = 0.9; key.size_y = 0.4
    key.energy = v["key"]
    key.color = (1.0, 0.97, 0.92)          # leggermente caldo
    ok = bpy.data.objects.new("Key", key); scena.collection.objects.link(ok)
    ok.location = pos
    punta(ok, (0.08, -0.05, 0))            # punta un po' oltre il centro: gradiente galleria
    # Fill: debole, dal lato opposto, più alto e morbido
    fill = bpy.data.lights.new("Fill", "AREA")
    fill.size = 2.0; fill.energy = v["fill"]; fill.color = (0.93, 0.96, 1.0)
    of = bpy.data.objects.new("Fill", fill); scena.collection.objects.link(of)
    of.location = (1.2, -0.9, 1.3)
    punta(of, (0, 0, 0))

def punta(obj, bersaglio):
    from mathutils import Vector
    d = Vector(bersaglio) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

# ---------------------------------------------------------------- camere (ortografiche frontali)
def camera(nome, scala):
    c = bpy.data.cameras.new(nome)
    c.type = "ORTHO"; c.ortho_scale = scala
    o = bpy.data.objects.new(nome, c); scena.collection.objects.link(o)
    o.location = (0, 0, 1.0)
    return o

cam_desk = camera("Cam_desktop", LARGHEZZA_VISTA)
# mobile 9:16: ortho_scale = lato lungo (verticale). Tarato perché un filo della trama
# appaia grande come su desktop (iPhone 390×844 vs desktop 1440×900).
cam_mob = camera("Cam_mobile", LARGHEZZA_VISTA * 0.59)

def imposta(cam, w, h, perc=100):
    scena.camera = cam
    scena.render.resolution_x, scena.render.resolution_y = w, h
    scena.render.resolution_percentage = perc
    scena.cycles.dicing_camera = cam

def salva_render(percorso, fmt="JPEG", qualita=88, profondita="8", raw=False):
    st = scena.render.image_settings
    st.file_format = fmt
    if fmt in ("JPEG", "WEBP"):
        st.quality = qualita
    if fmt == "PNG":
        st.color_mode = "RGB"; st.color_depth = profondita; st.compression = 90
    scena.render.filepath = percorso
    if raw:
        st.color_management = "OVERRIDE"
        st.view_settings.view_transform = "Raw" if "Raw" in [e.identifier for e in st.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"
        st.view_settings.look = "None"
        st.display_settings.display_device = "sRGB"
    else:
        st.color_management = "FOLLOW_SCENE"
    bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- 1) anteprime varianti di luce
tela.data.materials[0] = mat
scena.cycles.samples = 32
for var in VARIANTI:
    crea_luci(var)
    # ritaglio 1:1 al centro, 960×540 al 100% → scala trama come nel finale 1920
    imposta(cam_desk, 1920, 1080, 50)
    salva_render(os.path.join(ANTEPRIME, f"luce_{var}.jpg"))
    print("anteprima", var, "fatta")

if SOLO_ANTEPRIME:
    sys.exit(0)

# ---------------------------------------------------------------- 2) render finali
crea_luci(VARIANTE_SCELTA)
scena.cycles.samples = CAMPIONI
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(QUI, "tela.blend"))

uscite = [("desktop", cam_desk, 3840, 2160), ("mobile", cam_mob, 1440, 2560)]
for nome, cam, w, h in uscite:
    tela.data.materials[0] = mat
    imposta(cam, w, h)
    salva_render(os.path.join(MASTER, f"tela-{nome}-master.png"), "PNG")

    # mappe dati: stessa camera, stessa risoluzione, niente denoise
    tela.data.materials[0] = mat_dati
    scena.cycles.use_denoising = False
    scena.cycles.samples = 16
    suffisso = "" if nome == "desktop" else "-mobile"
    for modo in ("normal", "height"):
        dati(modo)
        png = os.path.join(ASSETS, f"tela-{modo}{suffisso}.png")
        salva_render(png, "PNG", raw=True)
    scena.cycles.use_denoising = True
    scena.cycles.samples = CAMPIONI

tela.data.materials[0] = mat
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(QUI, "tela.blend"))

# ---------------------------------------------------------------- 3) versioni web (JPG/WebP ridotti)
sys.path.insert(0, QUI)
import ottimizza_asset
ottimizza_asset.ottimizza()
print("FATTO")
