import * as d3 from "d3";

export const orderedStages = {
  metadata: {
    id: "erdaye.ordered-stages",
    name: "Ordered stages",
    description: "Ordered process stages without inventing dates or durations.",
    categories: ["sequences"],
    code: "https://github.com/ydfnnn/erdaye"
  },
  dimensions: [
    { id: "order", name: "Order", validTypes: ["number"], required: true },
    { id: "label", name: "Stage label", validTypes: ["string", "number"], required: true },
    { id: "detail", name: "Detail", validTypes: ["string", "number"], required: false }
  ],
  mapData(data, mapping) {
    return data.map((row) => ({
      order: Number(row[mapping.order.value]),
      label: String(row[mapping.label.value] ?? ""),
      detail: mapping.detail?.value ? String(row[mapping.detail.value] ?? "") : ""
    })).sort((a, b) => a.order - b.order);
  },
  visualOptions: {
    width: { type: "number", label: "Width", default: 1040, group: "artboard" },
    height: { type: "number", label: "Height", default: 460, group: "artboard" },
    background: { type: "text", label: "Background", default: "#ffffff", group: "artboard" },
    lineColor: { type: "text", label: "Line color", default: "#8b9aa5", group: "chart" },
    nodeColor: { type: "text", label: "Node color", default: "#d99a45", group: "chart" },
    textColor: { type: "text", label: "Text color", default: "#243746", group: "labels" }
  },
  styles: {},
  render(svgNode, data, options) {
    const width = Number(options.width || 1040);
    const height = Number(options.height || 460);
    svgNode.setAttribute("width", String(width));
    svgNode.setAttribute("height", String(height));
    svgNode.setAttribute("viewBox", "0 0 " + width + " " + height);
    const margin = { left: 90, right: 90, top: 90, bottom: 90 };
    const centerY = Math.round(height * 0.48);
    const x = d3.scalePoint()
      .domain(data.map((item) => item.label))
      .range([margin.left, width - margin.right])
      .padding(0.35);

    const svg = d3.select(svgNode);
    svg.append("rect")
      .attr("id", "background")
      .attr("width", width)
      .attr("height", height)
      .attr("fill", options.background || "#ffffff");

    const points = data.map((item) => ({ ...item, x: x(item.label), y: centerY }));
    svg.append("path")
      .attr("id", "stage-path")
      .attr("d", d3.line().x((item) => item.x).y((item) => item.y)(points))
      .attr("fill", "none")
      .attr("stroke", options.lineColor || "#8b9aa5")
      .attr("stroke-width", 4)
      .attr("stroke-linecap", "round");

    const nodes = svg.append("g").attr("id", "stage-nodes")
      .selectAll("g").data(points).join("g")
      .attr("transform", (item) => "translate(" + item.x + "," + item.y + ")")
      .attr("data-order", (item) => item.order);

    nodes.append("circle")
      .attr("r", 15)
      .attr("fill", options.nodeColor || "#d99a45")
      .attr("stroke", options.textColor || "#243746")
      .attr("stroke-width", 2);

    nodes.append("text")
      .attr("y", -34)
      .attr("text-anchor", "middle")
      .attr("fill", options.textColor || "#243746")
      .attr("font-size", 15)
      .attr("font-weight", 700)
      .text((item) => item.label);

    nodes.append("text")
      .attr("y", 38)
      .attr("text-anchor", "middle")
      .attr("fill", options.textColor || "#243746")
      .attr("font-size", 12)
      .text((item) => String(item.order).padStart(2, "0"));

    if (data.some((item) => item.detail)) {
      nodes.append("title").text((item) => item.detail);
    }

    svg.append("text")
      .attr("x", width / 2)
      .attr("y", height - 28)
      .attr("text-anchor", "middle")
      .attr("fill", options.textColor || "#243746")
      .attr("font-size", 12)
      .text("顺序关系；没有日期字段，因此节点间距不表示持续时间");
  }
};
