/**
 * Poses for the group-photo challenge.
 *
 * Add your own: put a reference image in public/poses/ and add a line below.
 *   text:   what to do, shown big on screen
 *   people: how many people the pose needs. It's only picked when there are at least
 *           this many singers (a 2-person pose can come up with 3 singers; the group
 *           decides who does it, everyone else is still in the photo).
 *   image:  optional, the path of the reference image (starts with /poses/)
 */
export interface Pose {
  text: string;
  people: number;
  image?: string;
}

export const POSES: Pose[] = [
  // Examples: replace these with your own.
  { text: 'Your best rock-star face', people: 1 },
  { text: 'Back to back, arms crossed', people: 2 },
];

/** A random pose that fits the number of singers, or null if none fit. */
export function pickPose(singers: number, not?: Pose | null): Pose | null {
  const fitting = POSES.filter((pose) => pose.people <= singers);
  const options = fitting.length > 1 ? fitting.filter((pose) => pose !== not) : fitting;
  return options.length ? options[Math.floor(Math.random() * options.length)] : null;
}
