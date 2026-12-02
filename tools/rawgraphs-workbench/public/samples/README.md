# Workbench sample data

- fortune500-metro-revenue.csv: exact values copied from the canonical CASE-0001 base CSV; no coordinates are added.
- case-0002-stages.csv: exact stage table from canonical CASE-0002.
- case-0002-relations.csv: relation table from CASE-0002 plus one derived field, link_weight=1 per row, used only to let Sankey render each relation as one equal structural link. It is not a measured business flow.
- us-states-2020-population.csv: shared canonical dataset in 08-RAWGraphs可执行数据可视化工作台/数据集; sourced from U.S. Census Bureau 2020 Census Table 2 and official Census Regions / Divisions. SHA is checked in tests.
