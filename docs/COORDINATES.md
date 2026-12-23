# Forma Coordinate Pipeline (`docs/COORDINATES.md`)

All paper detection and AR projection transforms pass through a single authoritative pipeline implemented in [cameraMapping.ts](../packages/loomis-core/src/cameraMapping.ts) (`runCoordinatePipeline`) and [homography.ts](../packages/loomis-core/src/homography.ts).

## 1. Camera-to-Screen Pipeline (4 Explicit Stages)

Given a normalized quad `[TL, TR, BR, BL]` in decoded camera frame coordinates $p_{\text{norm}} \in [0, 1]^2$:

### Stage 1: Snapshot Pixels (`snapshotPx`)
$$p_{\text{snap}} = \big(p_x \cdot W_{\text{snap}},\; p_y \cdot H_{\text{snap}}\big)$$
where $(W_{\text{snap}}, H_{\text{snap}})$ is the decoded image width and height.

### Stage 2: Upright Pixels (`uprightPx`)
Applies EXIF tag normalization (`1..8`) when not already baked by `ImageManipulator` (`resolveEffectiveExifOrientation`), or automatically rotates $90^\circ$ clockwise when an un-tagged Android CameraX sensor output arrives in landscape $(W_{\text{snap}} > H_{\text{snap}})$ for a portrait preview $(W_{\text{prev}} < H_{\text{prev}})$:
- **$90^\circ$ CW (`EXIF 6` / Android sensor fallback):** $(u_x, u_y) = (1 - y,\; x)$, $(W_{\text{eff}}, H_{\text{eff}}) = (H_{\text{snap}}, W_{\text{snap}})$
- **$180^\circ$ (`EXIF 3`):** $(u_x, u_y) = (1 - x,\; 1 - y)$
- **$270^\circ$ CW (`EXIF 8`):** $(u_x, u_y) = (y,\; 1 - x)$, $(W_{\text{eff}}, H_{\text{eff}}) = (H_{\text{snap}}, W_{\text{snap}})$
- **Horizontal mirror (optional front camera):** $u_x \leftarrow 1 - u_x$
$$p_{\text{upright}} = \big(u_x \cdot W_{\text{eff}},\; u_y \cdot H_{\text{eff}}\big)$$

### Stage 3: Preview Pixels (`previewPx`, with `cover` Aspect-Fill Crop)
Let $A_{\text{img}} = W_{\text{eff}} / H_{\text{eff}}$ and $A_{\text{view}} = W_{\text{view}} / H_{\text{view}}$ (measured identically via `onLayout` on both **Calibrate** and **AR Canvas** full-screen `flex: 1` camera containers so there is zero zoom/offset jump between screens):
- If $A_{\text{img}} > A_{\text{view}}$ (horizontal center-crop):
  $$f_x = \frac{A_{\text{view}}}{A_{\text{img}}},\quad c_x = \frac{1 - f_x}{2},\quad v_x = \frac{u_x - c_x}{f_x},\quad v_y = u_y$$
- If $A_{\text{img}} < A_{\text{view}}$ (vertical center-crop):
  $$f_y = \frac{A_{\text{img}}}{A_{\text{view}}},\quad c_y = \frac{1 - f_y}{2},\quad v_x = u_x,\quad v_y = \frac{u_y - c_y}{f_y}$$

### Stage 4: Screen DP (`screenDp`) & Hardware Pixels (`previewPx`)
$$p_{\text{dp}} = \big(v_x \cdot W_{\text{view}},\; v_y \cdot H_{\text{view}}\big), \qquad p_{\text{prev}} = \big(p_{\text{dp},x} \cdot \text{PixelRatio},\; p_{\text{dp},y} \cdot \text{PixelRatio}\big)$$

After Stage 4, the 4 corners are sorted in preview space cleanly into **`[TL, TR, BR, BL]`**.

---

## 2. Paper-Space in Millimeters & Hartley-Normalized Homography

Physical A4 dimensions (ISO 216) are represented in **millimeters**:
- **Portrait A4:** `[0,0] → [210,0] → [210,297] → [0,297]` mm
- **Landscape A4:** `[0,0] → [297,0] → [297,210] → [0,210]` mm

1. **Hartley Point Normalization:** Both source paper-mm corners $\mathbf{X}_i$ and destination screen corners $\mathbf{u}_i$ are translated to their centroids and isotropically scaled so mean Euclidean distance from the origin equals $\sqrt{2}$ (`hartleyNormalizePoints`).
2. **DLT Solve & Denormalization:** Solved in normalized space, then denormalized via $H = T_{\text{dst}}^{-1} H_{\text{norm}} T_{\text{src}}$, achieving **$< 0.5\text{ px}$** 4-corner reprojection error (`computeReprojectionErrorPx`).
3. **Art Placement in Millimeters:** Normalized artwork `[0..1] × [0..1]` is aspect-fit inside the printable safe zone (`[10 .. W_mm - 10] × [10 .. H_mm - 10]`, **10 mm margin**), scaled around paper center, shifted by `(nudgeXMm, nudgeYMm)` in millimeters (`mapNormalizedArtToPaperMm`), and projected via $H$ onto the live preview.
