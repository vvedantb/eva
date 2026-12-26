# Pages no longer move when a scrollbar appears

## Before

- Page content moved sideways when late data or a tab made the page scroll. Only two automation pages reserved the space.
- Opening a dialog moved a page that scrolls, because the reserved space and the dialog's own margin both applied.

## After

- Every scrolling page reserves the scrollbar's space. Full-height and full-bleed pages do not.
- Opening a dialog no longer moves the page.
