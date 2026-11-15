# AR-Loomis

**An Android-first portrait drawing and AR tracing application powered by on-device computer vision.**

AR-Loomis helps beginners and hobby artists learn portrait drawing using the Loomis method and trace facial outlines through a live camera overlay.

> **Important:** Drawing guides appear on the phone screen over the live camera view. They are not physically projected, printed, or placed onto the paper.

## Project Overview

AR-Loomis allows users to place their smartphone on a tripod above an A4 sheet of paper (recommended distance: 25–35 cm).

The application displays a live camera view of the paper with drawing guides overlaid on the phone screen. Users follow these guides and manually draw on the physical paper.

The application provides two main modes:

### 1. Learn Mode

Generates a five-step Loomis construction guide from an uploaded portrait.

The five steps are:

1. **Cranium Circle** – Establish the basic skull shape.
2. **Side-Plane Cuts** – Identify the side planes of the head.
3. **Centerline and Brow Line** – Establish facial direction and eye-level proportions.
4. **Nose and Chin Lines** – Establish vertical facial proportions.
5. **Jaw Construction** – Complete the basic facial structure.

All five guide layers are generated before the drawing session begins. Their geometry remains unchanged when users switch between steps.

### 2. AR Trace Mode

Displays the facial outline of a reference image over the live camera view of the paper.

Users can adjust the outline detail and appearance to make manual tracing easier.

## Key Features (MVP)

- Google one-tap login and guest access.
- Capture a photo or select one from the gallery.
- Portrait cropping and quality validation.
- Face detection and landmark extraction.
- Five-step Loomis drawing guide.
- Full-screen drawing canvas.
- Live camera-based AR tracing.
- Automatic A4 paper detection.
- Manual four-corner paper calibration.
- Perspective correction using homography.
- Adjustable overlay opacity.
- Black, cyan and red guide colors.
- Adjustable detail slider.
- Flip, grid and alignment lock.
- Camera movement and drift detection.
- Local gallery and drawing session saving.
- Offline-first core functionality.

## Technology Stack

| Technology | Purpose |
|---|---|
| Expo | Mobile application framework |
| React Native | Mobile UI |
| TypeScript | Application and geometry logic |
| Expo Camera | Live camera access |
| MediaPipe Face Landmarker | Facial landmark detection |
| OpenCV | Edge detection and paper detection |
| React Native SVG / Skia | Vector guide rendering |
| Expo SQLite | Local data storage |
| FastAPI | Future backend |
| Supabase | Future authentication and cloud services |

**Note:** OpenCV and MediaPipe integration may require custom native Android modules and an Expo development build. Expo Go alone may not support the required native functionality.

## Core Engineering Principles

1. **Deterministic Geometry:** Loomis guides are calculated from facial landmarks, not generated using generative AI.
2. **On-device Processing:** Facial landmarks and image processing remain on the device in the MVP.
3. **Immutable Guide Layers:** Generate all five Loomis steps once and store their vector geometry.
4. **Offline-first:** Core drawing and tracing features should work without internet access.
5. **Privacy:** No face recognition. Provide clear consent information and a delete-all-data option.

## Planned Architecture

```text
AR-Loomis/
│
├── README.md
├── docs/
│   ├── PRD.md
│   ├── algorithms.md
│   └── architecture.md
│
├── apps/
│   └── mobile/
│
├── packages/
│   └── loomis-core/
│
└── .gitignore
```

This is the proposed repository structure. Modules will be implemented progressively.

## User Workflow

1. Open the application.
2. Continue as guest or sign in.
3. Capture or upload a portrait.
4. Crop and validate the image.
5. Select Learn Mode or AR Trace Mode.
6. Position the phone above the A4 paper.
7. Calibrate paper corners automatically or manually.
8. View the drawing guides over the live camera.
9. Adjust tracing controls.
10. Draw manually on paper and save the session.

## Future Features (Post-MVP)

- AI-powered sketch feedback.
- Shading assistance.
- Voice drawing coach.
- Additional drawing subjects.
- Multiple languages.
- iOS support.

These features are intentionally postponed to keep the initial version achievable within six weeks.

## Development Timeline

The project will be developed in stages:

- Stage 1: Product clarification.
- Stage 2: Product Requirements Document.
- Stage 3: Loomis geometry and computer vision algorithms.
- Stage 4: Application architecture.
- Stage 5: UX and wireframes.
- Stage 6: Development and testing plan.
- Stage 7: Implementation.

## Current Technical Challenges

- Accurate face landmark extraction.
- Consistent Loomis geometry across different face angles.
- Reliable paper detection under different lighting conditions.
- Real-time homography and camera tracking.
- Performance across different Android devices.
- Native OpenCV and MediaPipe integration.

## Privacy and Security

The MVP is designed around local image processing.

- Portrait images are not uploaded to a server.
- Face recognition is not implemented.
- Users receive clear camera and photo consent information.
- Users can delete locally stored application data.

## Project Status

**Currently in the planning and architecture phase.**

This is a student-led project focused on making portrait drawing more accessible through computer vision and mobile technology.

## License

License yet to be decided.
