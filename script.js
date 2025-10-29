/* script.js */

// (async () => { ... })(); 立即执行异步函数，便于使用 await 加载数据
(async () => {
    // --- 1. 初始化地图和全局配置 ---
    
    // 创建 Leaflet 地图实例
    const map = L.map('map').setView([20, 0], 2);

    // --- 2. 全局变量和数据映射 ---

    // 国家的中文名到 ISO A3 代码的映射表
    // **注意：'中国' 包含 'CHN' 和 'TWN' 以便同时高亮轮廓**
    const countryNameMap = {
        '中国': ['CHN', 'TWN'], 
        '美国': ['USA'],
        '俄罗斯': ['RUS'],
        '法国': ['FRA'],
        '德国': ['DEU'],
        '日本': ['JPN'],
        '印度': ['IND'],
        '巴西': ['BRA'],
        '加拿大': ['CAN'],
        '澳大利亚': ['AUS'],
        '英国': ['GBR'],
        '台湾': ['TWN'], 
        '香港': ['HKG'], 
        '澳门': ['MAC'],
    };

    let worldLayer = null; 
    let adminLayer = null; 
    let highlightedLayers = []; 
    let layerControl = null; 

    // 样式定义
    const defaultStyle = { className: 'country-default' };
    const highlightStyle = { className: 'country-highlight' };
    const adminStyle = { className: 'admin-boundary' };

    // --- 3. DOM 元素获取 ---
    const searchInput = document.getElementById('searchInput');
    const searchButton = document.getElementById('searchButton');
    const resetButton = document.getElementById('resetButton');
    const infoPanel = document.getElementById('infoPanel');

    // 绑定事件
    searchButton.addEventListener('click', handleSearch);
    resetButton.addEventListener('click', resetMap);
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleSearch();
        }
    });

    // --- 4. 核心功能函数 ---

    /**
     * 加载 GeoJSON 数据并添加到地图
     */
    async function loadWorldMap() {
        infoPanel.innerHTML = '<p>正在加载世界地图数据...</p>';
        try {
            const response = await fetch('data/world-countries.json');
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            const data = await response.json();

            worldLayer = L.geoJson(data, {
                style: defaultStyle,
                onEachFeature: onEachFeature 
            }).addTo(map);

            initLayerControl();
            infoPanel.innerHTML = '<p>世界地图加载成功。请输入国家名进行搜索。</p>';

        } catch (error) {
            console.error('无法加载世界地图数据:', error);
            infoPanel.innerHTML = `<p style="color: red;">错误：无法加载 data/world-countries.json 文件。</p>`;
        }
    }

    /**
     * 为每个国家 GeoJSON Feature 定义交互行为
     */
    function onEachFeature(feature, layer) {
        // **使用 GeoJSON 文件中正确的属性名**
        const countryName = feature.properties.name || 'N/A';
        const isoCode = feature.properties['ISO3166-1-Alpha-3'];
        
        // 绑定弹窗 (Popup)
        layer.bindPopup(`<strong>${countryName} (${isoCode})</strong>`);

        // 鼠标交互效果 (悬停)
        layer.on({
            mouseover: (e) => {
                const l = e.target;
                if (highlightedLayers.includes(l)) return; 
                l.setStyle({ className: 'country-hover' });
            },
            mouseout: (e) => {
                const l = e.target;
                if (highlightedLayers.includes(l)) return; 
                worldLayer.resetStyle(l); 
            },
            click: () => {
                if (isoCode) {
                    const chineseName = Object.keys(countryNameMap).find(key => countryNameMap[key].includes(isoCode));
                    if (chineseName) {
                        highlightCountryByName(chineseName);
                    } else {
                        highlightCountryByCode([isoCode], isoCode); 
                    }
                }
            }
        });
    }

    /**
     * 处理搜索按钮点击/回车事件
     */
    function handleSearch() {
        const chineseName = searchInput.value.trim();
        if (!chineseName) return;
        highlightCountryByName(chineseName);
    }

    /**
     * 根据中文名，获取 ISO 数组并触发高亮
     */
    function highlightCountryByName(chineseName) {
        const isoCodes = countryNameMap[chineseName];

        if (isoCodes && isoCodes.length > 0) {
            highlightCountryByCode(isoCodes, chineseName);
        } else {
            alert(`未找到 "${chineseName}" 的数据。`);
            infoPanel.innerHTML = `<p style="color: red;">未找到国家 "${chineseName}" 的 ISO 编码映射。</p>`;
        }
    }

    /**
     * 根据 ISO 代码数组高亮国家并加载行政区划
     */
    async function highlightCountryByCode(isoCodes, chineseName) {
        if (!worldLayer) return;

        resetHighlight();
        let bounds = null;
        let foundAny = false;

        // 遍历所有国家图层并高亮匹配的
        worldLayer.eachLayer((layer) => {
            // **使用 GeoJSON 文件中正确的属性名**
            const featureIsoCode = layer.feature.properties['ISO3166-1-Alpha-3'];

            if (isoCodes.includes(featureIsoCode)) {
                layer.setStyle(highlightStyle);
                layer.bringToFront(); 
                highlightedLayers.push(layer); 

                // 合并边界
                if (bounds) {
                    bounds.extend(layer.getBounds());
                } else {
                    bounds = layer.getBounds();
                }
                foundAny = true;
            }
        });

        if (foundAny && bounds) {
            // 缩放并平移到高亮区域
            map.fitBounds(bounds, { padding: [50, 50] });

            // 尝试加载行政区划
            const mainIsoCode = isoCodes[0]; 
            loadAdminDivisions(mainIsoCode, chineseName, isoCodes);
        } else {
             infoPanel.innerHTML = `<p style="color: red;">错误：GeoJSON 数据中未找到 ISO 编码: ${isoCodes.join(', ')}。</p>`;
        }
    }

    /**
     * 重置高亮样式和行政区划
     */
    function resetHighlight() {
        highlightedLayers.forEach(layer => {
            worldLayer.resetStyle(layer);
        });
        highlightedLayers = []; 
        
        if (adminLayer) {
            map.removeLayer(adminLayer);
            if(layerControl) layerControl.removeLayer(adminLayer); 
            adminLayer = null;
        }
    }

    /**
     * 重置地图视图和所有高亮/行政区划
     */
    function resetMap() {
        resetHighlight();
        map.setView([20, 0], 2); 
        infoPanel.innerHTML = '<p>请搜索一个国家以查看详情。</p>';
        searchInput.value = '';
    }

    /**
     * 动态加载并显示国家的行政区划
     */
    async function loadAdminDivisions(mainIsoCode, chineseName, allIsoCodes) {
        let statusMessage = `<h3>${chineseName}</h3>`;

        // 处理 '中国' 的特殊提示
        if (chineseName === '中国' && allIsoCodes.includes('TWN')) {
            statusMessage += `<p style="color: orange;">** 提示：已高亮 ${allIsoCodes.join(' 和 ')} 轮廓。**<br>`;
            statusMessage += `正在尝试加载 ${mainIsoCode} (大陆) 的一级行政区划。</p>`;
        } else {
            statusMessage += `<p>正在加载 ${chineseName} 的一级行政区划...</p>`;
        }
        infoPanel.innerHTML = statusMessage;

        const filePath = `data/${mainIsoCode}_adm1.json`;

        try {
            const response = await fetch(filePath);
            if (!response.ok) throw new Error('File not found');
            const adminData = await response.json();

            // 创建新的 GeoJSON 图层
            adminLayer = L.geoJson(adminData, {
                style: adminStyle,
                onEachFeature: (feature, layer) => {
                    const adminName = feature.properties.NAME_1 || 'N/A';
                    layer.bindPopup(`<strong>${adminName}</strong><br>${chineseName}`);
                }
            }).addTo(map);
            
            // 将行政区划图层添加到图层控制器
            if (layerControl) {
                layerControl.addOverlay(adminLayer, `${chineseName} 行政区划 (L1)`);
            }

            infoPanel.innerHTML = `${statusMessage} <p style="color: green;">✔ 已成功加载行政区划。</p>`;

        } catch (error) {
            // 捕获文件不存在的错误
            console.warn(`无法加载行政区划数据: ${filePath}`, error);
            infoPanel.innerHTML = `${statusMessage} <p style="color: red;">✘ 警告：未找到本地行政区划文件 ${mainIsoCode}_adm1.json。</p>`;
        }
    }

    // --- 5. 额外功能：图层控制器 (Layer Control) ---
    
    function initLayerControl() {
        layerControl = L.control.layers(null, {
            "世界国家轮廓": worldLayer
        }, {
            position: 'topright', 
            collapsed: true 
        }).addTo(map);
    }

    // --- 启动应用 ---
    loadWorldMap();

})();