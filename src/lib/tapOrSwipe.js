// A press on a strip that also scrolls sideways (the tags of a program card, #272):
// a tap opens what the strip belongs to, a finger that slid the strip only scrolls it.
import { appPoint } from './portraitLock.js';

/** How far a finger may drift and still make a tap, in CSS pixels. */
export const TAP_SLOP_PX = 10;

/** Where a press is: the finger as the user sees the app, and how far the strip is scrolled. */
export function pressStart(event) {
  return { ...appPoint(event), scrollLeft: event.currentTarget.scrollLeft };
}

/** True when the press moved the finger or the strip under it: a swipe, not a tap. */
export function isSwipe(start, end) {
  if (!start) return false;
  return Math.abs(end.x - start.x) > TAP_SLOP_PX
    || Math.abs(end.y - start.y) > TAP_SLOP_PX
    || Math.abs(end.scrollLeft - start.scrollLeft) > 1;
}
