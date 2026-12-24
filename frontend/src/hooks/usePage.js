import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * Names the browser tab and, after moving to another page, starts at the top with the focus on
 * its heading. Otherwise keyboard and screen reader users stay where the last page was.
 * Give the returned ref to the page's <h1 tabIndex={-1}>.
 */
const usePage = (title) => {
  const heading = useRef(null);
  const firstPage = useRef(useLocation().key === "default");

  useEffect(() => {
    document.title = title ? `${title} | MediFlow OS` : "MediFlow OS";
  }, [title]);

  useEffect(() => {
    if (!firstPage.current) {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
  }, []);

  return heading;
};

export default usePage;
