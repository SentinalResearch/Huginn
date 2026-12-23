/**
 * `setup_check` module: the app's Mentor icon (the same drawing as the Code screen's header
 * button, screens/code/HeaderControls.tsx), whose sparkle grows when the Mentor wakes.
 */

/** The icon; `.sleep`, `.wake` and `.awake` around it animate the sparkle (15-setup-journey.css). */
export function MentorIcon() {
  return (
    <svg className="mico" viewBox="0 0 16 16" aria-hidden>
      <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5V11h.5" />
      <path className="spk" d="M8 5.2l.5 1.3 1.3.5-1.3.5L8 8.8l-.5-1.3-1.3-.5 1.3-.5z" />
    </svg>
  );
}
