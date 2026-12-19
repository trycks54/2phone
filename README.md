# 2Phone (Pass)

Use https://trycks54.github.io/2phone/ in Aura Browser on the right. Launch that same URL on the left through the magician’s AuraClip link or tag. Keep both phones upright with Bluetooth enabled. Use one spectator per performance.

Aura Browser opens on the supplied home screen. Tap **Calculator** or the **Camera** icon at the bottom right. Swipe up from the white bar or slightly above it to return home from Calculator, Camera or photo preview. The other icons, time and badges are part of the still image. Hold near the top of the home screen for the custom screenshot menu.

Either phone can take the photo. The latest successful shot replaces the shared object on both phones. If the magician takes the photo, the spectator can receive and send the object back over the App Clip camera.

1. Allow camera access. For a patterned mat, steady the phone, remove the deck and tap the nine-dot button and choose **Set background**. Keep the camera and lighting fixed while placing the deck. For a single shot, skip that step. Center a small, contrasting object in the middle of the grid. Leave a margin on all four sides. A matte, evenly lit surface works best.
2. Tap the shutter. Tap the lower-left thumbnail to open the full-screen preview. Start a drag directly on the visible object to move it, even before pairing. Pinch with two fingers to zoom from 1× to 5×. The object scales with the photo. Drag the background while zoomed in to pan. The green dot means the other phone is ready for a transfer. Gray means waiting and amber means connected.
3. Touch the object to lift it. Pause before releasing to leave it in place. A moving release glides and slows down. When the dot is green, flick toward the other phone hard enough to reach the edge, or drag outward and release within 24 CSS pixels of the edge. The object enters from the opposite edge and glides to a stop. Flick it back from the receiving screen. It continues across the photo with the incoming direction and speed, and you can catch it anywhere. All four edges work.
4. At 1×, swipe down from the top margin of the preview to return to the camera. Tap the photo to hide or show the date, thumbnail and controls. On desktop, press Escape to return to the camera. The thumbnail reopens the latest photo. A successful new shot replaces it.

Tap ƒ to toggle the grid. The nine-dot menu also offers **Choose photo**. The VIDEO and SIRI labels change the selection visually, as in the camera reference. Pass captures still photos only.

Set background uses the actual empty scene and resets on retake. Single shots use a nearby patch matched to the surrounding texture. Patterns, hard shadows and similar colors may leave artifacts. Retake if the edge looks wrong. Only the cutout and control messages go through AuraKit. The page does not upload or save the photo. The calculator and photo viewer are part of the page.

Motion uses the bundled [Matter.js 0.20.0](https://github.com/liabru/matter-js) with zero gravity and fixed 60 Hz physics steps. Grab the deck during a glide to stop it. In solo mode, a quick flick rebounds from the screen edges. To remove the object, slowly drag it to any edge and lift your finger there. Tap the screen to bring it back. If the connection drops, the phone holding the object keeps it. The library and its MIT license are in `vendor/`.

Gesture design inspired by [Aura Icons](https://github.com/splitter77/aura_icons). Reload both phones together when updating the app.

For desktop rehearsal, open the URL in a regular browser and launch both views in separate side-by-side windows in the same browser profile. Choose a portrait photo with a centered object. This uses BroadcastChannel locally and does not test Aura Bluetooth.

## Magician’s background

Copy a screenshot, hold the top of the home screen, then tap **Paste screenshot** in Aura Browser. Allow paste if prompted or use **Photos** to choose a saved screenshot. Use a screenshot from the same phone for the closest fit. The image fills the screen and may crop at the edges. It stays local until you replace it, switch to Calculator or reload the page.

Hold the top fifth of the screen for about a second to bring back the controls. Select **Calculator** to show the working calculator without the controls. The spectator’s object moves above either background.

The Photos-style viewer shows the device's local date and time when you captured or imported the image. The back arrow returns to the camera. Favorite and brightness are local preview controls. Copy, share and download use the original unmasked frame captured by Pass. Removing a preview clears the current session on both phones and leaves the phone's photo library untouched.

## Zoom and save

On the receiving phone, pinch two fingers together or spread them apart to resize the object while the background stays fixed. Lift both fingers before flicking or tapping. The displayed width in CSS pixels follows the object in either direction, including a vanish and reveal. Further App Clip photo zoom scales the object from its new size. Physical size may vary slightly with the display.

Press Volume Up on either phone to vanish the visible object. Press Volume Up again on the phone where you want it to appear, centered at its current size. This also works solo.

In either camera’s photo preview, press Volume Down to save the visible photo crop with the current brightness and object position. Once the object leaves, the saved view shows the repaired background. Viewer controls and black margins are excluded. AuraKit opens the iOS share sheet when direct saving is unavailable. Choose **Save Image** if offered. Pass only reports success after AuraKit confirms a save. The shortcut is inactive outside the photo preview.

## Vanish and reveal

Tap the visible object on either phone to make it disappear. Tap the App Clip preview or the magician’s screen to bring it back at that point. Wait for green before revealing on the other phone. While the object is visible, a tap on the photo background still toggles the viewer controls. A drag or pinch does not count as a tap.
