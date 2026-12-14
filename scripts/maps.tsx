import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, writeFileSync } from "node:fs";
import { topics } from "../src/ui/maps.js";
import { MindMap } from "../src/ui/MindMap.js";

for (const topic of topics)
  for (const lang of ["zh", "en"] as const) {
    const file = "docs/maps/" + topic.id + "-" + lang + ".svg";
    const svg =
      renderToStaticMarkup(React.createElement(MindMap, { topic, lang })) +
      "\n";
    if (process.argv.includes("--check")) {
      if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== svg)
        throw Error("Run npm run maps to refresh " + file);
    } else writeFileSync(file, svg);
  }
