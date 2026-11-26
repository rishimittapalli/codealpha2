# Camera capture and photo uploads

## What will change
- Add a camera control beside the post text area, with live preview, capture, retake, and cancel actions.
- Handle unavailable cameras, denied permissions, and capture/upload failures with clear feedback.
- Keep device photo selection, preview, remove/change, and text-only, photo-only, or combined posts working.
- Store uploaded images in the existing private storage and keep displaying them through the existing feed.
- Preserve the current SocialSphere layout and theme; do not add a separate backend or alter the database.

## Technical details
- Use the browser camera API only after the user clicks the camera control, and stop camera tracks when the preview closes or the component unmounts.
- Reuse the existing private upload helper and post creation flow; convert captured images to uploadable files.
- Validate the requested JPG/JPEG, PNG, and WEBP formats while retaining existing supported behavior.
- Verify the camera preview and controls at mobile and desktop widths, then run relevant existing checks.