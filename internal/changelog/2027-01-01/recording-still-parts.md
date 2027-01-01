# Recordings skip quickly through still parts

## Before
- A recording played at normal speed while the agent waited and nothing changed on screen.

## After
- On web and phone, a part in which nothing changes for more than 3 seconds plays at 4x, with a "4x" badge.
- Normal speed is back half a second before the next change and at each new chapter. The first second of a still part also plays at normal speed, so there is time to read it.
- The video file is not cut, and the timeline keeps the real times.

## Research
- ffmpeg's `freezedetect` averages over the whole frame. In test recordings it missed a ticked checkbox, a changed digit and a slow fade. The detector compares the brightest changed pixel instead and caught all of them.
- On real pages, the blinking Eva icon and video key frames looked like changes. A median over three samples removes both.

## Decisions
- The sandbox finds the still parts once, at upload, so that web and phone play the same way. It took 0.2 to 0.7 seconds for a recording of about 15 seconds.
- A page with a spinner or a blinking text cursor plays at normal speed, because the motion can be the thing the recording shows.
- There is no setting.

## Follow-ups
- The badge does not show in full screen on web, because the browser shows only the video there.
