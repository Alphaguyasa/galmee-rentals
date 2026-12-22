"use client";

import dynamic from "next/dynamic";

/** The ad maker reads the draft kept on this phone and draws a picture, so it only runs in the browser. */
export const AdMakerLoader = dynamic(() => import("./ad-maker"), {
  ssr: false,
  loading: () => <div aria-hidden className="h-96 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />,
});
