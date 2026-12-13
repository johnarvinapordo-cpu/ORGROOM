/** Calculate a compact, viewport-safe position for the calendar date popup. */
export function calculateCalendarPopupPosition({
  anchorRect = null,
  viewportWidth,
  viewportHeight,
  preferredWidth = 430,
  preferredHeight = 590,
  mobileBreakpoint = 680
}) {
  const width = Math.min(preferredWidth, Math.max(280, viewportWidth - 24));
  const maxHeight = Math.max(180, Math.min(preferredHeight, viewportHeight - 24));
  const mobile = viewportWidth <= mobileBreakpoint;
  let left = anchorRect ? anchorRect.left : (viewportWidth - width) / 2;
  let top = anchorRect ? anchorRect.bottom + 8 : 12;

  if (mobile) {
    left = (viewportWidth - width) / 2;
    top = (viewportHeight - maxHeight) / 2;
  } else {
    if (left + width > viewportWidth - 12) left = (anchorRect?.right ?? left) - width;
    left = Math.min(Math.max(12, left), viewportWidth - width - 12);
    if (top + maxHeight > viewportHeight - 12) top = (anchorRect?.top ?? top) - maxHeight - 8;
    top = Math.min(Math.max(12, top), viewportHeight - maxHeight - 12);
  }

  return { left: Math.round(left), top: Math.round(top), width, maxHeight };
}
