# 音乐史地图数据

`public/maps/china-countries.json` 和 `public/maps/western-countries.json` 使用 [Natural Earth 1:50m Admin 0 Countries](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/) 矢量数据，固定为 [v5.1.2 发布版](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2)。原始数据 SHA256 为 `3e458fc036ad0a66411f2c1e6cac49c5d7bfb81cb1123bc513b22511a2b7fdeb`。

Natural Earth 数据属于[公共领域](https://www.naturalearthdata.com/about/terms-of-use/)。两张底图均为现代地理参考。中国视图使用 `ADM0_A3_CN` 和港澳地区代码为中国范围着色。中国内置人物使用经纬度定位，旧图上保存的教师点位可由原教师重新定位。

中国视图的省界来自同一发布版中的 [1:50m Admin 1 边界线](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_50m_admin_1_states_provinces_lines.geojson)，筛选 `ADM0_A3=CHN` 并沿用原底图的经纬度范围。该文件的 SHA256 为 `72cca93c850d412628a5da4bc5ebfe21ba4d376eb34611bde6b623ee73f0fdcf`。已有本地副本时可通过 `--province-lines` 传入文件。

生成步骤如下，浏览器运行时无需安装 Python、地图 SDK 或联网调用地图服务。

```sh
python -m pip install shapely==2.1.2
python scripts/maps/make-western-countries.py
```

如果已下载[原始 GeoJSON](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_countries.geojson)，可直接作为脚本参数。脚本会核验原始文件的 SHA256，并进行地理范围裁剪、拓扑保留简化、相邻国家着色、中文名称和标签点处理。
