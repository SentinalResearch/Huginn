/**
 * App shell: the narrow icon rail on the far left, like Xcode's navigator selector.
 *
 * Switches between the editor and Settings, and shows or hides the Mentor. Icons are simple
 * line drawings, so they read clearly at 17 px in both light and dark mode.
 */

export type RailPage = "code" | "settings";

export interface RailProps {
  page: RailPage;
  onPage: (page: RailPage) => void;
  mentorOpen: boolean;
  onMentor: (open: boolean) => void;
  /** False on the welcome screen, where there is no editor or Mentor to show. */
  projectOpen: boolean;
}

export function Rail({ page, onPage, mentorOpen, onMentor, projectOpen }: RailProps) {
  return (
    <nav className="rail" aria-label="Sections">
      <button className={page === "code" ? "on" : ""} title="Code" aria-label="Code" onClick={() => onPage("code")}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M8 6l-6 6 6 6M16 6l6 6-6 6" />
        </svg>
      </button>
      {projectOpen && (
        <button className={mentorOpen && page === "code" ? "on" : ""} title="Mentor (⌘K)" aria-label="Mentor" onClick={() => onMentor(!mentorOpen)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
          </svg>
        </button>
      )}
      <span className="sp" />
      <button className={page === "settings" ? "on" : ""} title="Models and appearance" aria-label="Settings" onClick={() => onPage("settings")}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" />
        </svg>
      </button>
    </nav>
  );
}
