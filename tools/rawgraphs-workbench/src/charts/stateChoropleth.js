import * as d3 from "d3";
import { feature } from "topojson-client";

let stateTopology = null;

export function setStateTopology(topology) {
  stateTopology = topology;
}

export const stateChoropleth = {
  metadata: {
    id: "erdaye.state-choropleth",
    name: "State choropleth",
    description: "Joins state-level data to Census-derived state geometries using two-digit FIPS.",
    categories: ["geography"],
    code: "https://github.com/ydfnnn/erdaye"
  },
  dimensions: [
    { id: "state", name: "State FIPS", validTypes: ["string", "number"], required: true },
    { id: "value", name: "Value", validTypes: ["number"], required: true },
    { id: "label", name: "Label", validTypes: ["string"], required: false }
  ],
  mapData(data, mapping) {
    return data.map((row) => ({
      stateFips: String(row[mapping.state.value]).padStart(2, "0"),
      value: Number(row[mapping.value.value]),
      label: mapping.label?.value ? String(row[mapping.label.value]) : String(row[mapping.state.value])
    }));
  },
  visualOptions: {
    width: { type: "number", label: "Width", default: 1040, group: "artboard" },
    height: { type: "number", label: "Height", default: 680, group: "artboard" },
    background: { type: "text", label: "Background", default: "#ffffff", group: "artboard" },
    borderColor: { type: "text", label: "State border", default: "#ffffff", group: "chart" }
  },
  styles: {},
  render(svgNode, data, options) {
    if (!stateTopology || !stateTopology.objects || !stateTopology.objects.states) {
      throw new Error("缺少 us-atlas 州界拓扑数据。");
    }
    const width = Number(options.width || 1040);
    const height = Number(options.height || 680);
    svgNode.setAttribute("width", String(width));
    svgNode.setAttribute("height", String(height));
    svgNode.setAttribute("viewBox", "0 0 " + width + " " + height);
    const geo = feature(stateTopology, stateTopology.objects.states);
    const values = new Map(data.map((row) => [row.stateFips, row]));
    const matched = geo.features.filter((item) => values.has(String(item.id).padStart(2, "0")));
    const missing = data.filter((row) => !geo.features.some((item) => String(item.id).padStart(2, "0") === row.stateFips));
    if (missing.length) {
      throw new Error("以下 state_fips 未匹配州界：" + missing.map((row) => row.stateFips).join(", "));
    }

    const projection = d3.geoAlbersUsa().fitExtent([[30, 30], [width - 30, height - 110]], geo);
    const path = d3.geoPath(projection);
    const extent = d3.extent(data, (row) => row.value);
    const color = d3.scaleSequential(d3.interpolateYlOrRd).domain(extent);

    const svg = d3.select(svgNode);
    svg.append("rect")
      .attr("id", "background")
      .attr("width", width)
      .attr("height", height)
      .attr("fill", options.background || "#ffffff");

    svg.append("g").attr("id", "state-map")
      .selectAll("path").data(matched).join("path")
      .attr("d", path)
      .attr("data-state-fips", (item) => String(item.id).padStart(2, "0"))
      .attr("data-population", (item) => values.get(String(item.id).padStart(2, "0")).value)
      .attr("fill", (item) => color(values.get(String(item.id).padStart(2, "0")).value))
      .attr("stroke", options.borderColor || "#ffffff")
      .attr("stroke-width", 1.1)
      .append("title")
      .text((item) => {
        const row = values.get(String(item.id).padStart(2, "0"));
        return row.label + ": " + row.value.toLocaleString("en-US") + " 人";
      });

    const defs = svg.append("defs");
    const gradient = defs.append("linearGradient").attr("id", "population-legend");
    gradient.append("stop").attr("offset", "0%").attr("stop-color", color(extent[0]));
    gradient.append("stop").attr("offset", "100%").attr("stop-color", color(extent[1]));
    const legendWidth = 280;
    const legendX = (width - legendWidth) / 2;
    const legendY = height - 65;
    svg.append("rect").attr("x", legendX).attr("y", legendY).attr("width", legendWidth).attr("height", 12).attr("fill", "url(#population-legend)");
    svg.append("text").attr("x", legendX).attr("y", legendY - 9).attr("font-size", 12).attr("fill", "#243746").text("Population (people)");
    svg.append("text").attr("x", legendX).attr("y", legendY + 30).attr("font-size", 11).attr("fill", "#52636e").text(Math.round(extent[0]).toLocaleString("en-US"));
    svg.append("text").attr("x", legendX + legendWidth).attr("y", legendY + 30).attr("font-size", 11).attr("text-anchor", "end").attr("fill", "#52636e").text(Math.round(extent[1]).toLocaleString("en-US"));
    svg.append("text").attr("x", width / 2).attr("y", height - 10).attr("font-size", 11).attr("text-anchor", "middle").attr("fill", "#52636e").text("2020 Census resident population · State boundaries: 2017 Census cartographic data");
    svgNode.setAttribute("data-matched-geometries", String(matched.length));
  }
};
