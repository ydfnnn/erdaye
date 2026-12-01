export const SCIMG_THEME = {
  profileId: "SP-001",
  version: "1.0.0",
  ruleIds: ["S01", "S02", "S03", "S04"],
  tokens: {
    background: "#263B4A",
    foreground: "#F2F0E8",
    muted: "#AAB8C2",
    accent: "#DFA34A",
    neutralMark: "#C4D0D8"
  },
  measuredFromReference: false
};

export function applySCIMGTheme(svg, { chartId, preserveDataColor = true } = {}) {
  const background = svg.querySelector("#background");
  if (background) background.setAttribute("fill", SCIMG_THEME.tokens.background);

  svg.querySelectorAll("text").forEach((node) => {
    node.setAttribute("fill", SCIMG_THEME.tokens.foreground);
    if (!node.getAttribute("font-family")) node.setAttribute("font-family", "Arial, sans-serif");
  });

  if (chartId === "ordered-stages") {
    const line = svg.querySelector("#stage-path");
    if (line) line.setAttribute("stroke", SCIMG_THEME.tokens.muted);
    svg.querySelectorAll("#stage-nodes circle").forEach((node) => {
      node.setAttribute("fill", SCIMG_THEME.tokens.accent);
      node.setAttribute("stroke", SCIMG_THEME.tokens.foreground);
    });
  }

  if (chartId === "barchart" && !preserveDataColor) {
    svg.querySelectorAll(".bars rect").forEach((node) => node.setAttribute("fill", SCIMG_THEME.tokens.accent));
  }

  if (chartId === "state-choropleth") {
    svg.querySelectorAll("#state-map path").forEach((node) => {
      node.setAttribute("stroke", SCIMG_THEME.tokens.background);
      node.setAttribute("stroke-width", "1.25");
    });
    svg.querySelectorAll("#state-map path").forEach((node) => node.setAttribute("fill-opacity", "0.96"));
  }

  svg.setAttribute("data-scimg-profile", SCIMG_THEME.profileId);
  svg.setAttribute("data-scimg-version", SCIMG_THEME.version);
  svg.setAttribute("data-scimg-rules", SCIMG_THEME.ruleIds.join(","));
  return SCIMG_THEME;
}

export function attachSvgMetadata(svg, metadata) {
  const namespace = "http://www.w3.org/2000/svg";
  const previous = svg.querySelector("#erdaye-export-metadata");
  if (previous) previous.remove();
  const node = svg.ownerDocument.createElementNS(namespace, "metadata");
  node.setAttribute("id", "erdaye-export-metadata");
  node.textContent = JSON.stringify(metadata);
  svg.insertBefore(node, svg.firstChild);
  return node;
}
