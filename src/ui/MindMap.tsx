import React from "react";
import type { Topic } from "./maps";
export const palette = ["#147365", "#405ea2", "#8c5421", "#785199"];

interface Props {
  topic: Topic;
  lang: "zh" | "en";
  active?: number;
  choose?: (index: number) => void;
}

export function MindMap({ topic, lang, active, choose }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1200 390"
      width="1200"
      height="390"
      fontFamily="Arial, PingFang SC, Microsoft YaHei, sans-serif"
      role={choose ? "group" : "img"}
      aria-label={topic[lang][1]}
    >
      <title>{topic[lang][1]}</title>
      <desc>{topic[lang][2]}</desc>
      <rect width="1200" height="390" rx="20" fill="#f7faf9" />
      <g textAnchor="middle">
        {topic.branches.map((branch, i) => {
          const [label, first, second] = branch[lang];
          const side = i % 2 === 0 ? -1 : 1;
          const y = i < 2 ? 98 : 292;
          const x = 600 + side * 243;
          const leaf = 600 + side * 470;
          const color = palette[i];
          const on = active === i;
          const path = (a: number, b: number, c: number, d: number) =>
            ["M", a, b, "C", (a + c) / 2, b, (a + c) / 2, d, c, d].join(" ");
          return (
            <g
              key={i}
              fill={color}
              className="mind-branch"
              {...(choose
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-pressed": on,
                    "aria-label": [label, first, second].join(" · "),
                    onClick: () => choose(i),
                    onKeyDown: (e: React.KeyboardEvent) => {
                      if (["Enter", " "].includes(e.key)) {
                        e.preventDefault();
                        choose(i);
                      }
                    },
                  }
                : {})}
            >
              <path
                d={path(600 + side * 66, 195, x - side * 80, y)}
                fill="none"
                stroke={color}
                strokeWidth={on ? 5 : 3}
                opacity={on ? 1 : 0.64}
              />
              {[first, second].map((text, j) => {
                const top = y + (j ? 37 : -37);
                return (
                  <g key={j}>
                    <path
                      d={path(x + side * 72, y, leaf - side * 112, top)}
                      stroke={color}
                      strokeWidth="2"
                      fill="none"
                    />
                    <rect
                      x={leaf - 113}
                      y={top - 25}
                      width="226"
                      height="50"
                      rx="11"
                      fill="#fff"
                      stroke={color}
                      strokeOpacity=".35"
                    />
                    <text
                      x={leaf}
                      y={top + 6}
                      fontSize={lang === "zh" ? 18 : 17}
                      fill="#203849"
                    >
                      {text}
                    </text>
                  </g>
                );
              })}
              <rect
                className="mind-node"
                x={x - 81}
                y={y - 30}
                width="162"
                height="60"
                rx="14"
                stroke={color}
                strokeWidth="2"
                fill={
                  on ? color : ["#e0f2ec", "#e8eefc", "#fff0df", "#f2eafd"][i]
                }
              />
              <text
                x={x}
                y={y + 7}
                fontSize={lang === "zh" ? 21 : 19}
                fontWeight="bold"
                fill={on ? "#fff" : color}
              >
                {label}
              </text>
            </g>
          );
        })}
        <rect x="482" y="147" width="236" height="96" rx="22" fill="#173b40" />
        <text
          x="600"
          y="181"
          fontSize="13"
          letterSpacing="2"
          fontWeight="bold"
          fill="#acdcd0"
        >
          SCOUT / {topic.id.toUpperCase()}
        </text>
        <text
          x="600"
          y="216"
          fontSize={lang === "zh" ? 26 : 22}
          fontWeight="bold"
          fill="#fff"
        >
          {topic[lang][1]}
        </text>
      </g>
    </svg>
  );
}
