# Font Maker — Illustrated User Guide

Version 0.3.66 · For the nanpa-linja-n sitelen pona Font Maker · Works offline when included in the deployed site.

This is the **complete guide to the visible controls**. The screenshots are **schematic illustrations based on the current controls**, not photographs of a particular saved glyph. Purple indicates selected/editable controls; black indicates final glyph ink; pale grey indicates a reference or alignment guide.

<nav class="chapter-toc" aria-label="Guide chapters">
<strong>Chapters</strong>
<ol>
<li><a href="#overview">1. Getting started and finding your way around</a></li>
<li><a href="#drawing">2. Drawing tools and the canvas</a></li>
<li><a href="#grid">3. Visible grid, spacing and snapping</a></li>
<li><a href="#brush">4. Brush palette — stroke, smoothing and fill choices</a></li>
<li><a href="#editing">5. Edit palette — selections, transforms, history</a></li>
<li><a href="#paths">6. Paths palette — editable curves and joins</a></li>
<li><a href="#repair">7. Paths → Inspect &amp; repair outlines (advanced)</a></li>
<li><a href="#layers">8. Layers palette — independent drawings and live components</a></li>
<li><a href="#inspect">9. Inspect palette — grid, glyph data and the original outline</a></li>
<li><a href="#compounds">10. Compounds — two signs joined by &amp;, - or +</a></li>
<li><a href="#preview">11. Preview — see and adjust the font</a></li>
<li><a href="#typography">12. Metrics &amp; kerning — editing font spacing</a></li>
<li><a href="#export">13. Build &amp; export — fonts, font sheet and files</a></li>
<li><a href="#shortcuts">14. Handy gestures and troubleshooting</a></li>
</ol>
</nav>

<a id="faq"></a>
## Quick answers — FAQ

Start here for common problems. Each answer gives the **quick action first**, followed by a link to the illustrated instructions. The drawings show the actual meaning of the purple controls, not an invented extra tool.

![Quick recognition guide: a spiky joined curve and smoothed junction, grid lines, and selection handles versus vector anchors](./images/11-faq-quick-fixes.svg)

| I want to… / I see… | Quick answer | Illustrated details |
|---|---|---|
| **Remove a little spike where two curves meet** | Choose **⌁ Edit path**, click the *round purple junction*, then **Paths → Smooth junction**. Adjust the two small tangent handles if necessary. This is usually a kink, **not** a tiny backtracking spike. | [Curve join and spike walkthrough](#spike-between-curves) |
| **Select the join but keep getting a purple rectangle** | You're using **▣ Select**, which selects/resizes the entire shape. Switch to **⌁ Edit path** and select the actual interior junction. | [Recognise selection vs. path handles](#drawing) · [Paths](#paths) |
| **Join two lines or curves into one path** | Start the next Line/Curve at the highlighted open endpoint. For two existing paths, select their endpoints and choose **Join endpoints** or **Join smoothly**. | [Connect and edit paths](#paths) |
| **Draw a circle from its centre rather than a corner** | Normally drag from a corner; hold **Alt/Option** to start at the centre. On Linux, if Alt-drag moves your window, tick **Brush → Draw shapes from centre** instead. Hold **Shift** for a perfect circle (or square). | [Corner/centre shape diagram](#shape-gestures) · [Brush setting](#brush) |
| **Use the same brush width for the whole font** | Choose **Brush → Width** and **Smooth** once. They are remembered **per project**, including after switching glyphs or reopening the project. Existing drawings are not resized automatically. | [Brush defaults and what they affect](#brush) |
| **Make a straight line end square or flat** | Open **Brush → Line / Curve end caps** and choose **Flat** (ends exactly at the anchor) or **Square** (projects half a width past the anchor). Draw a new Line or Curve. | [Visual comparison of cap styles](#brush) |
| **Use a square Pencil or Eraser** | Open **Brush → Pencil / Eraser tip**, choose **Square**, then draw or erase. This changes the complete brush footprint, not merely the ends. | [Round versus square tips](#brush) |
| **Remember Brush options when switching glyphs or projects** | Brush settings belong to each project: set them once; the same values return on the next glyph, after reopening, or after exporting/importing the project JSON. | [Project-wide drawing preferences](#brush) |
| **Make the grid visible / change the cell size** | Tick **Grid** above the canvas. Open **Inspect → Grid & snapping** and enter a spacing, normally **20 editor units**. | [Grid diagram and settings](#grid) |
| **Make a line or anchor follow the grid** | Open **Inspect → Grid & snapping**, enable **Snap to grid**. You may hide grid lines while snapping. Freehand Pencil/Eraser deliberately do not snap. | [What snaps and what doesn't](#grid) |
| **Erase everything inside a selected area** | Use **▣ Select** or **◌ Lasso** to select the area, then choose **◫ Eraser** or press **E**. The selection stays active; **Undo** restores the ink. | [Selection and erasing](#editing) |
| **Erase the pale-grey original glyph** | The grey silhouette is a protected reference. Use **Inspect → Show original filled silhouette** to hide it; copy or restore the glyph if you need editable ink. | [Imported reference controls](#inspect) |
| **Fill a shape or cut a transparent hole** | **Fill** operates inside a bounded region. For a transparent vector hole, draw a closed inner Bézier contour and set its role to **Hole**, or use a **Cut** layer. | [Bézier paths](#paths) · [Layer types](#layers) |
| **Remove a detected tiny loop or crossing** | Open **Paths → Inspect & repair outlines**, run **Check outline**, select the reported issue and use the *matching* repair. Use **Undo** if the result is unsuitable. | [Repair diagram and cautions](#repair) |
| **Make a curved stroke smoother** | For a joined kink use **Smooth junction**. For bumpy freehand ink, adjust **Brush → Smooth** or select artwork and choose **Smooth outline**. | [Junction smoothing](#paths) · [Brush smoothing](#brush) |
| **Stop editing or moving the wrong layer** | Open **Layers**, click the layer you intend to edit, and check its **lock**, **eye**, and **export** switches. Keep a simple single layer until you need more. | [Layers illustration](#layers) |
| **Reuse a glyph and update copies automatically** | Open **Layers → Linked components (advanced)** and link to the source glyph. Transform the link independently without changing the source. | [Linked components](#layers) |
| **Preview my newly edited font** | Open **Preview** and type. It redraws by itself after every change; there is nothing to build. | [Preview](#preview) |
| **Adjust cartouche lines, tallies or stacks** | In **Preview**, use the tabs **Ends**, **Lines & spacing**, **Heights** and **All - and +**. The exported font uses the same settings. | [Preview](#preview) |
| **Adjust the width or kerning of a glyph** | Open **Metrics & kerning**. Select a glyph or pair and watch the live diagrams while changing the numbers. Click **Save spacing** or **Save pair**. | [Typography controls](#typography) |
| **Save work to another computer** | Use **Save project file** to preserve editable artwork. **Export Compact** or **Export Extended** produces OTF, TTF and WOFF2 fonts; **Use on this site** only installs fonts in this browser. | [Projects and exports](#overview) · [Portable fonts](#export) |
| **Find why export is failing** | Read the message in the status line. **Build & export → Font quality checks → Check project** lists problems in drawings, with links to them. | [Build & export](#export) · [Troubleshooting](#shortcuts) |

**Where is the button?** **FAQ** is immediately before **ⓘ Help** in the drawing toolbar. Both open this local guide in a separate tab; **FAQ** jumps here, while **Help** starts at the overview. Each movable palette's **?** still opens its own detailed section.

---

<a id="overview"></a>
## 1. Getting started and finding your way around

![Font Maker tabs, glyph library, drawing canvas and floating tool palettes](./images/01-workspace.svg)

- **Draw glyph** is where you make and edit individual shapes. The glyph catalogue is on the left, the canvas is central, and optional floating palettes overlay it only while open.
- **Metrics & kerning** edits advance widths, left side bearings, glyph-pair spacing and optional kerning classes, with immediate schematic diagrams.
- **Preview** draws any text from your project at once, and holds the controls for compounds, cartouches, long *pi*, tallies and characters.
- **Build & export** names the font, exports it, puts it on this site and makes the font sheet PDF.
- **FAQ** (immediately beside **Inspect**) opens quick solutions. **ⓘ Help** beside it opens this complete guide. The **?** in a floating palette jumps to its relevant illustrated section.

**Basic workflow:** select **jan** or another glyph from the left → choose **Pencil** → draw on white canvas → optionally edit with Select or Curve → open **Preview** and type some text → use **Build & export → Export Compact** or **Export Extended**.

### Project and file buttons (at the top)

| Control | What it does | Important detail |
|---|---|---|
| Active project | Select another local project | The current editor saves to IndexedDB when available. |
| **+ New** | Create a separate editable project | Does not overwrite existing named projects. |
| **Delete project** | Remove the selected saved project | Confirm the destructive action. |
| **Open project** | Import a previously exported editable JSON project | Different from installing a compiled font ZIP. |
| **Import font** | Start a project using an existing TTF/OTF | You must provide and acknowledge the imported font's licence. |
| **Import ZIP** | Restore a compatible exported *editable* project/font ZIP | The verified ZIP carries its licence manifest. |
| **Import sheet** | Make a font from a filled-in drawing sheet (PDF) | The sheet's own licence box is used. |
| **Save project file** | Download editable JSON | Use this for backups and moving editable work between computers. |

### Glyph library

**Find a glyph** searches name/aliases. **Glyph category** filters sitelen pona, printable ASCII, custom slots or special controls. **All / Drawn / Missing** filters by editing status. Click a glyph pill to work on that glyph; the thumbnail reflects saved editable artwork. The grey source guide is not your new drawing.

<a id="drawing"></a>
## 2. Drawing tools and the canvas

![Current drawing toolbar with selected icon and editable selection versus path nodes](./images/03-toolbar-selection.svg)

The toolbar uses short glyph icons to save canvas space. **Hover or focus a tool to read its full name.** The purple-highlighted icon indicates the active tool.

| Tool | Gesture / result | Good for |
|---|---|---|
| **▣ Select** | Click a vector object or drag empty space to marquee-select; resize with square handles | Moving, copying, scaling or erasing a chosen area |
| **◌ Lasso** | Trace an irregular boundary around artwork | Selecting part of a complex shape |
| **✎ Pencil** | Press and drag freehand | Rough drawing; smoothing is optional |
| **◫ Eraser** | Drag to erase; with a Select/Lasso region already active, choosing Eraser erases that region immediately | Removing editable ink, not the grey source guide |
| **╱ Line** | Drag a straight segment; begin on a highlighted endpoint to continue a path | Straight edges and connected outlines |
| **◯ Circle** | Drag from a corner for an ellipse; **Shift** makes a circle; **Alt/Option** draws outward from the centre | Rounded shapes and holes |
| **▢ Rectangle** | Drag from a corner; **Shift** makes a square; **Alt/Option** draws outward from the centre | Block forms |
| **⌒ Curve** | Drag endpoints, then drag or click the purple bend control; can start at an existing endpoint | Rounded strokes, arches and joining paths |
| **▰ Fill** | Click a bounded region, or select an area first and choose Fill | Filling closed editable regions |
| **⌁ Edit path** | Click anchors, drag tangent handles, add Bézier nodes and edit contours | Precise outline correction |
| **✥ Pan** | Drag to move the view without drawing; Space+drag also pans | Navigating a zoomed canvas |

**Zoom:** mouse wheel (over canvas), **+**, **−**, and **Fit** in the canvas header. Zoom and pan change only the view, never the stored outline. **Metrics** shows the font baseline and, for special slots, joining-rail guides. **Original glyph reference** in Inspect controls the pale grey source silhouette.

<a id="shape-gestures"></a>
### Circle and Rectangle: drag from a corner or from the centre

![Four examples of ellipse and rectangle drawing from a bounding-box corner, from a centre, and with Shift constraining equal width and height](./images/12-shape-origins.svg)

By default, the **first click is one corner** of the shape's bounding box. Drag to its opposite corner. While dragging, a **thin purple dashed box** shows the bounds; that guide disappears when you release the pointer and is **not exported** into the font. For the Circle tool, unequal width/height makes an ellipse; for Rectangle, an ordinary rectangle.

| Gesture | Circle tool | Rectangle tool |
|---|---|---|
| **Drag** | Ellipse, first point at a corner | Rectangle, first point at a corner |
| **Shift + drag** | Perfect circle | Square |
| **Alt/Option + drag** | Ellipse, first point at its **centre** | Rectangle, first point at its **centre** |
| **Shift + Alt/Option + drag** | Circle from the centre | Square from the centre |

**Linux alternative:** Some Linux window managers move the whole window when you Alt-drag. Open **Brush → Draw shapes from centre** (checkbox) to use centre-origin drawing *without* Alt. With that box checked, Alt/Option temporarily switches **back** to corner-origin drawing. The last saved preference is restored whenever you reopen the project. **Alt/Option on Mac is the ⌥ Option key.** The centre-origin option affects only new Circle/Rectangle shapes; it never repositions existing ones.

> **Tip:** Use **Shift** to maintain equal width and height; use **Snap to grid** independently for consistent anchor placement. Only Pencil, Eraser and Lasso remain freehand.

### What the purple squares mean

Eight squares surrounding a *rectangle* are **selection resize handles**. A small purple *circle* at the bend or junction of an existing path is an **editable node**. These are different features. Select **Edit path** when you want to change an actual Bézier anchor rather than resize the whole shape.

<a id="grid"></a>
## 3. Visible grid, spacing and snapping

![Artboard-aligned 20-unit square grid, with major lines and path anchors](./images/02-grid.svg)

**The checked Grid box now draws real horizontal and vertical lines on the white artboard.** It no longer just changes the surrounding striped area.

| Setting | Location | Initial value | Effect |
|---|---|---|---|
| **Grid** | Drawing canvas header | On | Shows/hides pale grey grid lines behind editable ink and purple handles. |
| **Grid spacing (editor units)** | **Inspect → Grid & snapping** | **20** | Distance between adjacent grid lines in artboard drawing coordinates. Choose 5–100 in steps of 5. |
| **Snap to grid** | **Inspect → Grid & snapping** | **Off** | Snaps new Line/Curve/Rectangle/Circle points, new Bézier anchors and dragged editable anchors to nearest grid intersections. |
| **Metrics** | Drawing canvas header | On | Shows the baseline and relevant cartouche/long-pi joining guides; independent of the grid. |

Every **fifth line is slightly darker**, so with 20-unit spacing the stronger lines occur every 100 units. Increasing spacing makes fewer, larger cells. Decreasing spacing makes a finer grid. The grid moves and scales together with the artboard under zoom/pan.

**Independent controls:** Grid OFF + Snap ON is allowed, as is Grid ON + Snap OFF. The cursor and existing shape *hit testing* remain free-positioned so nearby anchor handles still work. Pencil, Eraser, Lasso, Select and Pan are never grid-snapped. Bézier **tangent handles and bend controls remain free**, so you can adjust curvature smoothly between grid points. Grid settings are remembered in this browser and are **not included in exported glyphs or TTFs**.

**Try this:** choose 20 units → enable Snap → draw a Line from near one grid intersection to another. It starts and ends exactly on the nearest intersections. Disable Snap to draw unconstrained curves again.

<a id="brush"></a>
## 4. Brush palette — stroke, smoothing and fill choices

Open the floating **Brush** palette from its toolbar button. Move it by dragging its heading; **× Hide** closes it without shrinking the canvas; **?** opens this section.

| Setting | What to expect |
|---|---|
| **Width** | Default **9** editor units, saved for the **current project** and reused across glyphs and sessions. Controls Pencil, Eraser, Line, connected strokes and outlined shapes. Changing Width while artwork is selected can also resize that selection. |
| **Smooth** | Default **55%**, saved per project. Sets Pencil smoothing (0–100%); increasing it removes more hand jitter without changing previously drawn glyphs. |
| **Smooth outline** | Processes existing editable artwork; if Select/Lasso is active, targets only that region and protects its border. Undo reverses it. |
| **Auto-straighten / circle** | Recognises suitable freehand Pencil strokes and replaces them with editable geometric shapes. |
| **Solid shape** | When checked, new Circle/Rectangle shapes are filled rather than just outlined. |
| **Draw shapes from centre** | Off by default: drag from a corner. Check to make Circle and Rectangle start at their centre (Linux-friendly alternative to Alt/Option-drag). Alt/Option temporarily toggles the choice. |
| **Line / Curve end caps** | **Round** by default. **Flat** terminates the outline at the endpoint; **Square** adds half the stroke width beyond it. Saved on each new editable Line/Curve path, so changing the control later will not restyle previously drawn strokes. |
| **Pencil / Eraser tip** | **Round** by default. Choose **Square** for a square-shaped stamp swept along the whole freehand stroke. This applies to the raster drawing and the editable vector eraser footprint. |

![A Brush palette example showing width 9, smoothing 55 percent and an unchecked centre-origin checkbox, with an arrow indicating consistent settings across three different glyphs](./images/13-project-brush-defaults.svg)

![Line and curve caps compared: Round, Flat and Square against purple endpoint guides; round and square Pencil/Eraser stamps, all saved in a project](./images/14-brush-caps-and-tips.svg)

**Consistency across the font:** The current **Width**, **Smooth**, **Auto-straighten**, **Solid shape**, **Draw shapes from centre**, **Line / Curve end caps** and **Pencil / Eraser tip** belong to the *project*, not to a particular glyph. Set them once, switch to another glyph and keep drawing at the same width. They are autosaved with the project and included when you export/import its editable JSON. Switching to a *different project* restores that project's own preferences. Existing strokes and contours keep the geometry they were drawn with; a global width or cap preference change is not a destructive restyling command. **Smooth outline** is a command that edits selected artwork, not a persistent Brush option. A Line/Curve that you extend keeps its original cap style for that connected path.

A useful sequence is **Pencil → Smooth** at a moderate value → select an uneven area → **Smooth outline**. Avoid repeatedly smoothing already-clean shapes because each pass can soften useful corners.

<a id="editing"></a>
## 5. Edit palette — selections, transforms, history

![Selected shape resize handles and editable Bézier anchors in two examples](./images/03-toolbar-selection.svg)

Use **Select** for a rectangular marquee or to click an individual vector object; use **Lasso** for a freehand region. Drag inside the selection to move, or drag its perimeter squares to resize. Corner handles preserve proportions unless Shift is held; side handles adjust one dimension.

| Control | Action |
|---|---|
| **Select all** | Select editable artwork on the current layer. |
| **Copy / Cut / Paste** | Move reusable artwork between glyphs/projects; Cut also removes it from the source selection. |
| **Duplicate** | Add a copy without leaving the current glyph. |
| **Rotate left/right 90°** | Rotate the selected artwork by a quarter-turn. |
| **Rotate ° / Apply rotation** | Enter a custom angle, then apply. |
| **Scale % / Apply scale** | Set a scale percentage and apply it to selection. |
| **Flip H / Flip V** | Mirror selected artwork horizontally/vertically. |
| **Crop** | Retain only the selected area in editable raster art without changing glyph metrics. |
| **Delete** | Remove selected artwork. |
| **Deselect** | Clear selection handles and return to ordinary drawing. |
| **Copy glyph / Paste into glyph / Replace glyph** | Work with an entire glyph; Replace asks before overwriting. |
| **Undo / Redo** | Reverse/restore editable actions, including selected erasing and successful repairs. |
| **Clear glyph** | Removes the current active editable drawing after confirmation. |

**Selected Eraser and Fill:** first draw a Select/Lasso region. Click Eraser to clear *inside that region*, or Fill to add ink there. The selection stays active so you can adjust or Undo. The imported grey silhouette is only a guide and is not erased. Locked layers cannot be edited.

<a id="paths"></a>
## 6. Paths palette — editable curves and joins

![Line joined to Curve, then an interior Bézier junction ready for smoothing](./images/04-path-join.svg)

A line and a curve can share a node and become one editable path. Start a new Line or Curve close to a highlighted *open endpoint* to extend that path. Switch between Line and Curve without losing the connection.

**Recognising path controls:** square nodes at open ends can extend a path; circular nodes at an interior junction can be selected, dragged and smoothed; small tangent handles change the angle/curvature of Bézier segments. A purple bend handle changes a Curve tool's arc without moving its endpoints.

| Control | What to do |
|---|---|
| **Join endpoints** | Select one endpoint using Edit path, Shift-click another, then use Join endpoints. |
| **Join smoothly** | Connect the endpoints and align the curve direction. |
| **Smooth junction** | Select an interior node and align incoming/outgoing tangents to remove a kink. |
| **Close path** | Join first/last points of one open path into a closed contour. |
| **Close outline / Close hole** | Finish a Bézier contour as solid ink or transparent cutout. |
| **Cancel contour** | Discard the unfinished Bézier contour. |
| **Outline picker / Selected contour** | Select a finished path, then choose Filled (black) or Hole (transparent). |
| **Preview filled glyph** | Hide editing nodes and inspect the black silhouette. |

Inside **Edit nodes** (collapsed): advanced insertion/deletion/splitting, point type adjustment and extrema generation. Inside **Combine shapes** (collapsed): Union, Subtract, Intersect, Exclude. These operate on editable closed vector outlines; Undo restores the originals. Advanced operations do **not** need to be open for everyday drawing.

<a id="spike-between-curves"></a>
### How to fix a spike in a curve

![Curve kink before and after smoothing the connected tangent handles](./images/06-repair.svg)

1. Select **Edit path (⌁)**, not Select (▣).
2. Click the curve and then click the **purple interior junction** where two sections meet.
3. In Paths, use **Smooth junction** (near the top of that palette).
4. If the curve still needs adjusting, drag its smaller tangent handles individually.
5. Use **Undo** if the modification is not right.

**Why not begin with “Trim tiny spike”?** That command removes a short *backtracking segment in an outline*. A kink between joined curves is normally a tangent alignment problem, and smoothing the junction is preferable because it keeps the path intact.

<a id="repair"></a>
## 7. Paths → Inspect & repair outlines (advanced)

This panel is **closed by default**. These commands are for geometry problems; they do not repair ordinary freehand inaccuracies and are not required to export every glyph.

| Button | Purpose and caution |
|---|---|
| **Check outline** | Scan for duplicates, intersecting contours, tiny spikes, small Bézier loops and invalid holes. Does not change artwork. |
| **Safe cleanup** | Conservative cleanup of duplicate/zero-length points and winding where safe. |
| **Trim tiny spike** | Remove a short backtracking vector spike. Not for an ordinary tangent kink. |
| **Trim tiny Bézier loop…** | Remove a small detected loop on a curve after selecting the reported issue. |
| **Remove overlaps…** | Resolve overlaps using vector boolean processing; confirm the change. |
| **Resolve crossing…** | Attempt to regularise a self-crossing outline; inspect result and Undo if needed. |

Use **Check outline → click the finding → choose the matching repair**. Repair reports are not proof of perfectly valid font geometry; the Build & export quality checks provide another gate. Edits affect the active editable layer, and risky operations require explicit confirmation.

<a id="layers"></a>
## 8. Layers palette — independent drawings and live components

![Add and subtract layer composition forming a transparent hole](./images/05-layers.svg)

Open **Layers** for your current glyph. The list includes editable layers and a protected imported/Fairfax reference base. Click a layer to edit it. Double-click its label to rename. Reorder layers to change composition; eye controls visibility, lock prevents editing, and the export checkbox controls whether geometry contributes to TTF output.

| Layer type | Meaning | Example |
|---|---|---|
| **Add** | Add this layer's solid geometry | Main body of `jan` |
| **Cut (Subtract)** | Remove this layer's shape from the accumulated shape | A transparent centre/hole |
| **Keep (Intersect)** | Retain only shared filled areas | Clip a fill within another outline |
| **Guide** | Show reference artwork in the editor but not in export | Sketch or construction guide |

**+ Layer / Duplicate / Delete** manage editable layers. **Linked components (advanced)** lets a layer refer to another glyph's live outline, with independent position/scale/rotation. Changes to the source glyph can flow into dependent glyphs. Circular links are rejected. **Clipping & shape modifiers (advanced)** includes reversible layer composition, live boolean operands and clip boundaries. **Isolate layer** hides other editable layers for your view only; it does not change font export.

**Good habit:** keep the simple draw-on-one-layer workflow until a second layer genuinely helps. Complex layer effects are optional; they do not change Pencil/Curve tools.

<a id="inspect"></a>
## 9. Inspect palette — grid, glyph data and the original outline

![Contextual help question mark inside the floating tool palette header](./images/10-context-help.svg)

At the top of **Inspect**, **Grid & snapping** is a small collapsed section. It contains **Grid spacing** (default 20 editor units) and **Snap to grid** (off by default). The visibility checkbox itself stays in the drawing canvas header. See the [illustrated grid explanation](#grid).

The remaining Inspector sections are:

| Control | Meaning |
|---|---|
| **Word / slot name** | Identifies current glyph (from the fixed catalogue). |
| **Unicode assignment** | Shows the fixed Unicode/UCSUR value; read-only. |
| **Additional input aliases** | Alternative text names for this glyph. Click **Apply metadata** to save. |
| **Vector trace** | Preview of bitmap traced into SVG. |
| **Opacity threshold** | Determines which pixels count as solid in tracing. |
| **Outline simplification** | Controls path simplification of the traced raster outline. |
| **Export this glyph as SVG** | Download this individual glyph's vector output. |
| **Replace with SVG…** (top right of Draw glyph) | Replaces the whole glyph with a drawing made in another program and saved as an SVG. Choose its size and place first; you can go on editing it here, and Undo brings the old drawing back. Shapes, pen strokes and white over ink are read. Turn text into outlines and trace pictures first. For one compound, use **Preview → Two signs → Use an SVG…**, which takes one glyph ID. |
| **Show original filled silhouette** | Show/hide non-editable grey source art. |
| **Reference opacity** | Set grey guide transparency (independent of glyph ink). |
| **Joining-stroke alignment** | For special cartouche/long-pi slots only, inspect/confirm attachment geometry. |
| **Restore selected glyph from font** | Recover imported source art into the editable glyph. |

The **grey source silhouette**, **grid** and **Metrics baseline** are all separate visual layers, not font ink. Hiding them does not delete a glyph; using Eraser on the grey reference does not remove it.

<a id="compounds"></a>
## 10. Compounds — two signs joined by &, - or +

Three characters join signs:

| Typed | Called | What it does |
|---|---|---|
| `jan-pona` | stacking | The second sign goes above the first. |
| `jan+pona` | nesting | The second sign goes inside the first. |
| `jan&pona` | the font decides | Nests in signs with clear space inside, such as jan and tomo. Otherwise stacks. |

Everything about compounds is in **Preview**.

**Change one pair.** Click the compound in the preview, or choose the two signs under **Two signs**. Drag a sign to move it. Drag its round handle to resize it. Arrow keys move it by 10 units, or by 50 with Shift. Sizes snap to the ones that the font already has, so a placement uses no extra room in the font.

**Use one placement for every pair.** Tick **Use this placement for every jan&…**. Every other `jan&` pair then copies it. A pair with a placement of its own never changes.

**Change every stack or nest.** Use the tab **All - and +**.

**Draw a pair by hand.** Click **Draw this one myself**. The pair opens in Draw glyph, starting from how it looks now. Each one takes one glyph ID. There is no other limit, and the preview shows how many of the 65,535 are free.

**Which one is used?** Your drawing or placement of that exact pair comes first. Then an imported font's own drawing, then a "for every" placement, then the settings for all stacks and nests.

**Pairs from an imported font.** The font's own drawing is shown. Click **Place the signs myself** to replace it.

<a id="preview"></a>
## 11. Preview — see and adjust the font

![The Preview tab: text and drawing on the left, control tabs on the right](./images/12-preview-now.png)

Type in the box. The drawing below it is the font as it will be exported, and it follows every change you make. Tick **Show the exported font** to see the finished font drawn by your browser under it. The font is then built after every change, which can slow the preview down considerably, so untick it when you have checked. It is not remembered: it is off each time you open the page or another project.

Try:

```text
toki pona [jan pona]
["ABC"]
[nanpa½ :½ wan]
[jan,, telo,,]
pi(telo lete) pi jan
toki-pona toki+pona toki&pona
zz½ zz1/2 |½ |1/2
```

- `[ ]` makes a cartouche. Commas after a sign add tally marks.
- `pi( )` makes a long pi. It normally holds at least two words.
- `¼ ⅓ ½ ⅔ ¾`, or `1/4 1/3 1/2 2/3 3/4`, after a sign make it smaller. On their own they are ordinary fractions.
- Text in `"double quotes"` stays as letters. Codes such as `&hearts;` work there.
- `zz` and `|` are spaces.

**Other forms of a sign.** The standard names are the numbered ones. The others are aliases and give the same sign.

| Name | Aliases | Sign |
|---|---|---|
| `ale` | `ali` | ale |
| `ni` | `ni01` `niv` | ni, down |
| `ni02` | `ni>` `ni2` | right |
| `ni03` | `ni^` `ni3` | up |
| `ni04` | `ni<` `ni4` | left |
| `ni05` to `ni08` | `niv>` `ni^>` `ni^<` `niv<` | the four diagonals |
| `sewi02` | `sewi^` `sewi2` | the other sewi |

**Names as cartouches.** The site writes a capitalised toki pona word as a cartouche of random signs. The tick box shows that. The font itself keeps capitalised words as letters.

The text that you type in the preview is remembered in this browser, whichever font is open. **Reset text** brings the built-in text back.

| Tab | What it changes |
|---|---|
| **Two signs** | One compound. See [Compounds](#compounds). |
| **All - and +** | Sizes and positions for every stack and nest. |
| **Ends** | Cartouche ends, the start of long pi, and the tally mark. Draw your own under Draw glyph; it is joined to the lines for you. Drag the dashed line if it joins in the wrong place. |
| **Lines & spacing** | Cartouche and long pi lines, spacing, tallies, and extra line spacing. The sliders start at your font's own lines, and each changes only its own setting. **Pi & long-pi → Line height** moves the line away from the signs. Controls that shape a standard end are grey while your font has an end of its own. |
| **Heights** | Heights of signs in cartouches and of small signs. |
| **Characters** | Which other characters go into the small font, and what is kept from an imported font. |

**Space between two signs.** Drag a sign that follows another one, with a space between them. This is the same setting as pair kerning.

**Imported fonts.** What the font can draw is kept. The exception is a long glyph other than pi, such as `awen(tomo)`: only long pi is made here, and the export message says so if your font has others. Its ready-made compounds, extra signs, names and kerning stay. Every compound looks as it did in the original until you change it: placing or drawing a pair changes that pair, and changing a setting for every “-” or “+”, or for every `jan&…`, changes the pairs there that the font makes from two parts. Fractions, cartouches, tallies, long pi and quoted text are added. Signs, digits and punctuation that it lacks come from Fairfax, and **Characters** lists them. Draw them yourself to replace them. Some fonts make a pair from two parts, one for each sign. If those look wrong, untick **Its pairs made from two parts** under **Characters**, and the settings for `-` and `+` are used for them.

**Older projects.** Compounds from the older editors are listed in Preview with a before and after picture. Choose what to do with each. A copy of the project is saved first.

<a id="typography"></a>
## 12. Metrics & kerning — editing font spacing

Select a glyph in the list on the left, then open the tab.

**Glyph width.** **Advance width** is the distance to the next glyph. **Left bearing** is the space before the ink. The diagram changes as you type. **Save spacing** keeps the change and **Use original** removes it. An empty box means the original value.

**Pair spacing.** Choose the first and the following glyph and an **Adjustment**. Below zero brings them closer; above zero moves them apart. **Save pair** keeps it. **Kerning classes (advanced)** sets one value for groups of glyphs; a pair of its own comes first.

You can also drag signs apart in **Preview**. Both change the same setting. The diagrams are simple sketches, so check the result in Preview.

<a id="export"></a>
## 13. Build & export — fonts, font sheet and files

![The Build & export tab](./images/13-build-now.png)

**Font identity.** **Font family**, **Style**, **Version** and **PostScript base name** are written into the font. Click **Save font identity** after a change.

| Button | Result |
|---|---|
| **Export Compact** | A ZIP with sitelen pona, ASCII, fractions and the characters chosen under Preview → Characters. |
| **Export Extended** | The same signs with every character in Fairfax and in your imported font. Larger, and takes longer. |
| **Use on this site** | Puts the Extended fonts in this browser, for every page of nanpa-linja-n.com. |
| **Import font ZIP** | Puts fonts from an exported Extended ZIP on this site, on a phone or another computer. |
| **Export font sheet (PDF)** | Every sign of the font on a sheet to print or share. Page 1 is the SP Font Maker 5.0 drawing sheet, and **Import sheet** can read it back. Choose the licence box to tick; **Automatic** follows the project. |
| **Export editable project JSON** | The project, to keep or move to another computer. |
| **Export vector SVG assets ZIP** | Your drawings as SVG files. |
| **Export custom-name Unicode manifest** | The names and codes of your own signs, for website parsers. |

**Ligatures** turns typed words into signs. **Literal** keeps typed words as letters. Each comes as three files. **Install the OTF** on a computer: it is drawn exactly as designed, also on Linux. WOFF2 is for web pages. TTF is for programs that cannot use OTF; Linux can move parts of its signs by a pixel. Do not install the OTF and the TTF of one font together, because they have the same name. The ZIP also holds the licences, a quality report and the project itself, so opening it with **Import ZIP** brings everything back unchanged. Anyone you give the ZIP to gets the project too.

Every finished font is compared with the preview before it is saved. If anything differs, nothing is exported and the message says why.

**Installed site fonts** lists the fonts in this browser. **Delete** removes one; the project stays.

**Font quality checks (optional).** **Check project** looks for problems in drawings and links to them. It changes nothing.

<a id="shortcuts"></a>
## 14. Handy gestures and troubleshooting

| Gesture | Effect / reminder |
|---|---|
| **Space + drag** | Pan without modifying the glyph. |
| **Wheel** | Zoom around the pointer. |
| **F** | Fit whole canvas. |
| **Drag Circle/Rectangle from a corner** | Default: the first point is a bounding-box corner; the last point is the opposite corner. |
| **Shift while drawing Circle/Rectangle** | Keep equal width and height: perfect circle or square. |
| **Alt/Option-drag Circle/Rectangle** | Start from the centre. On Linux enable **Brush → Draw shapes from centre** instead if Alt-drag is intercepted. |
| **Shift+Alt/Option Circle/Rectangle** | Perfect circle or square, drawn outward from its centre. |
| **Brush Width/Smooth across glyphs** | Saved per project and reused across glyphs; the drawn geometry itself is unchanged. |
| **Alt-drag line/curve endpoint** | Move an existing endpoint. |
| **Click purple interior junction** | Select it for repositioning and tangent editing. |
| **Double-click Bézier segment in Edit path** | Insert an editable node on the segment. |
| **Enter / Shift+Enter (Bézier draft)** | Close filled contour / close hole. |
| **Esc (Bézier draft)** | Cancel unfinished contour. |
| **Ctrl+Z / Ctrl+Y** | Undo/Redo; may ask before travelling to another glyph. |
| **Drag palette heading** | Reposition floating palette. Arrow keys when focused also nudge it. |
| **Double-click palette heading** | Reset palette position. |
| **? in palette heading** | Open that palette's section in this guide. |

**Alt-drag moves my Linux window:** tick **Brush → Draw shapes from centre**, then drag normally; hold Shift if you want a circle/square. [Shape gestures](#shape-gestures).

**My brush width resets when changing projects:** settings are per project, not global across every project. Set Brush → Width once in the new project. [Brush defaults](#brush).

**I see only white, no grid:** confirm **Grid** at the top of Drawing canvas is checked; it draws on the *artboard*, not the striped area outside it. In Inspect → Grid & snapping, try 20-unit spacing.

**My Pencil is not snapping:** intentional. Pencil is freehand even with Snap enabled. Use Line/Curve/Bézier/Circle/Rectangle for grid-aligned construction.

**I can't erase the grey outline:** it is a protected reference, not editable ink. Inspect → Show original filled silhouette toggles it off.

**Small spike at joined curve:** choose **Edit path**, select the purple interior junction and **Smooth junction**; do not start with contour cleanup unless Check outline reports a genuine tiny backtracking spike.

**The reference or guides appear in preview:** check the drawing and editing layers; grey source, artboard grid and metrics do not enter TTF output.

**Changing a glyph didn't change a linked copy:** look at **Layers → Linked components**, and check that the source layer is exported and that two glyphs do not link to each other.

**Export stops or the preview shows an error:** the message names the sign or setting. Fix it or undo the last change. If it asks you to report it, save the project file and send it with the message.

---

*This guide is shipped as Markdown (`FONT_MAKER_USER_GUIDE.md`), a browsable HTML copy (`guide.html`), and local SVG examples. It requires no network connection or hosted fonts. Help links lead to stable headings in this document.*

### Importing a drawing sheet

**Import sheet** makes a font from one form only: the SP Font Maker drawing sheet, version 5.0, filled in and saved as a PDF. The blank template is linked in the dialog.

- Draw on it in a program that keeps real lines and shapes, such as Inkscape or Illustrator. Scans, photos and flattened pictures cannot be read.
- Use dark ink. White over ink rubs it out. Keep the black frames, because they show where the boxes are. Only page 1 is read.
- Draw the cartouche as one closed shape around the grey "a". It is cut into a left and a right end. Both ends are set to one height, so that they meet the lines above and below. The long pi start is fitted to its line in the same way.
- Empty boxes are filled in by the font maker. Missing signs come from Fairfax, which keeps the SIL Open Font License whatever is ticked on the sheet.
- The 22 spare boxes need a name. Names typed on the sheet are read. Handwritten ones are not, so type them on the screen that follows. The name of a word that has a box replaces that sign.

A sheet holds drawings only. Compounds, spacing and settings are not on it. Export a ZIP to keep everything.
