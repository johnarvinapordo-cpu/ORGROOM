import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCalendarPopupPosition } from '../src/utils/calendar-popup.js';

test('calendar popup anchors beside a date in the upper-left area', () => {
  const result = calculateCalendarPopupPosition({ anchorRect: { left: 30, right: 90, top: 50, bottom: 110 }, viewportWidth: 1440, viewportHeight: 900 });
  assert.equal(result.left, 30);
  assert.equal(result.top, 118);
  assert.equal(result.width, 430);
});

test('calendar popup flips left when the selected date is near the right edge', () => {
  const result = calculateCalendarPopupPosition({ anchorRect: { left: 1320, right: 1390, top: 100, bottom: 160 }, viewportWidth: 1440, viewportHeight: 900 });
  assert.equal(result.left, 960);
  assert.equal(result.top, 168);
  assert.ok(result.left + result.width <= 1428);
});

test('calendar popup flips upward near the bottom and remains inside the viewport', () => {
  const result = calculateCalendarPopupPosition({ anchorRect: { left: 300, right: 360, top: 790, bottom: 850 }, viewportWidth: 1440, viewportHeight: 900 });
  assert.equal(result.top, 192);
  assert.ok(result.top + result.maxHeight <= 888);
});

test('calendar popup becomes a centered compact card on mobile', () => {
  const result = calculateCalendarPopupPosition({ anchorRect: { left: 240, right: 300, top: 600, bottom: 650 }, viewportWidth: 390, viewportHeight: 844 });
  assert.equal(result.width, 366);
  assert.equal(result.left, 12);
  assert.equal(result.top, 127);
});
