import { useCallback, useEffect, useState } from "react";

export const ROUTES = ["analyzer", "saved", "experiments", "benchmarks", "schema", "settings"] as const;
export type Route = (typeof ROUTES)[number];

function readRoute(): Route {
  const name = window.location.hash.replace(/^#\/?/, "");
  return ROUTES.find((route) => route === name) ?? "analyzer";
}

export function useHashRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const navigate = useCallback((next: Route) => {
    window.location.hash = `/${next}`;
    window.scrollTo({ top: 0 });
  }, []);
  return [route, navigate];
}
