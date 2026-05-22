import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { WebView } from "react-native-webview";

export interface MapMarker {
  id: string | number;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  /** primary color for the pin */
  color?: string;
  /** if provided, draws a circle of this radius (meters) around the marker */
  radius?: number;
}

interface GoogleMapViewProps {
  markers: MapMarker[];
  centerLat?: number;
  centerLng?: number;
  zoom?: number;
  height?: number | string;
  mapType?: "default" | "satellite" | "terrain";
  mapTypeControls?: boolean;
  searchEnabled?: boolean;
  /** When user taps the map, returns lat/lng. Used for "ghim vị trí" */
  onMapPress?: (lat: number, lng: number) => void;
  /** When user taps a marker by id */
  onMarkerPress?: (id: string | number) => void;
  style?: object;
}

/**
 * Cross-platform Google-style map using Leaflet inside a WebView.
 * Tiles are served by Google's public tile servers so the look matches Google Maps.
 * Works on iOS, Android (Expo Go), and Web.
 */
export default function GoogleMapView({
  markers,
  centerLat,
  centerLng,
  zoom = 13,
  height = 320,
  mapType,
  mapTypeControls = false,
  searchEnabled = false,
  onMapPress,
  onMarkerPress,
  style,
}: GoogleMapViewProps) {
  const webRef = useRef<WebView>(null);
  const [internalMapType, setInternalMapType] = useState<"default" | "satellite" | "terrain">("default");
  const effectiveMapType = mapType ?? internalMapType;
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<Array<{ display_name: string; lat: string; lon: string }>>([]);

  const lyrs = effectiveMapType === "satellite" ? "s" : effectiveMapType === "terrain" ? "p" : "m";

  const center = useMemo(() => {
    if (centerLat != null && centerLng != null) return { lat: centerLat, lng: centerLng };
    if (markers.length > 0) {
      const lat = markers.reduce((s, m) => s + m.lat, 0) / markers.length;
      const lng = markers.reduce((s, m) => s + m.lng, 0) / markers.length;
      return { lat, lng };
    }
    return { lat: 21.37, lng: 105.59 };
  }, [centerLat, centerLng, markers]);

  const html = useMemo(() => {
    const markersJson = JSON.stringify(markers);
    return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html,body,#map{height:100%;margin:0;padding:0;background:#0A1628;}
  .pin{background:#00C897;color:#fff;border-radius:50% 50% 50% 0;width:28px;height:28px;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);}
  .pin span{transform:rotate(45deg);font-size:13px;font-weight:700;}
  .label{background:rgba(0,0,0,.75);color:#fff;font-size:11px;padding:2px 6px;border-radius:4px;font-family:-apple-system,Roboto,sans-serif;white-space:nowrap;border:none;box-shadow:none;}
  .leaflet-tooltip-top:before,.leaflet-tooltip-bottom:before,.leaflet-tooltip-left:before,.leaflet-tooltip-right:before{display:none;}
</style>
</head><body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var map = L.map('map',{zoomControl:true,attributionControl:false}).setView([${center.lat},${center.lng}], ${zoom});
  map.zoomControl.setPosition('bottomleft');
  var tile = L.tileLayer('https://mt1.google.com/vt/lyrs=${lyrs}&x={x}&y={y}&z={z}',{maxZoom:20,subdomains:['mt0','mt1','mt2','mt3']}).addTo(map);
  var tempMarker = null;
  function setMapType(lyrs){
    try{
      if(tile){map.removeLayer(tile);}
      tile = L.tileLayer('https://mt1.google.com/vt/lyrs='+lyrs+'&x={x}&y={y}&z={z}',{maxZoom:20,subdomains:['mt0','mt1','mt2','mt3']}).addTo(map);
    }catch(e){}
  }
  function setView(lat,lng,z){
    try{ map.setView([lat,lng], z || map.getZoom()); }catch(e){}
  }
  function setTempMarker(lat,lng,title){
    try{
      if(tempMarker){map.removeLayer(tempMarker); tempMarker=null;}
      tempMarker = L.marker([lat,lng]).addTo(map);
      if(title){tempMarker.bindTooltip(title,{permanent:false,direction:'top'}).openTooltip();}
    }catch(e){}
  }
  var data = ${markersJson};
  data.forEach(function(m){
    var color = m.color || '#00C897';
    var icon = L.divIcon({
      className:'',
      html:'<div class="pin" style="background:'+color+'"><span></span></div>',
      iconSize:[28,28],
      iconAnchor:[14,28]
    });
    var marker = L.marker([m.lat,m.lng],{icon:icon}).addTo(map);
    marker.bindTooltip(m.title + (m.subtitle?' · '+m.subtitle:''),{permanent:true,direction:'top',offset:[0,-26],className:'label'});
    marker.on('click',function(){
      if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify({type:'marker',id:m.id}));}
      else{window.parent && window.parent.postMessage(JSON.stringify({type:'marker',id:m.id}),'*');}
    });
    if(m.radius){
      L.circle([m.lat,m.lng],{radius:m.radius,color:color,fillColor:color,fillOpacity:.1,weight:1}).addTo(map);
    }
  });
  map.on('click',function(e){
    var p={type:'press',lat:e.latlng.lat,lng:e.latlng.lng};
    if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(p));}
    else{window.parent && window.parent.postMessage(JSON.stringify(p),'*');}
  });
  if(data.length>1){
    var bounds = L.latLngBounds(data.map(function(d){return [d.lat,d.lng];}));
    map.fitBounds(bounds,{padding:[40,40]});
  }

  function onNativeMessage(raw){
    try{
      var msg = JSON.parse(raw);
      if(msg.type==='setMapType' && msg.lyrs){ setMapType(msg.lyrs); }
      if(msg.type==='setView' && msg.lat!=null && msg.lng!=null){ setView(msg.lat,msg.lng,msg.zoom); }
      if(msg.type==='tempMarker' && msg.lat!=null && msg.lng!=null){ setTempMarker(msg.lat,msg.lng,msg.title||''); }
    }catch(e){}
  }
  document.addEventListener('message', function(e){ onNativeMessage(e.data); });
  window.addEventListener('message', function(e){ if(typeof e.data==='string'){ onNativeMessage(e.data); } });
</script>
</body></html>`;
  }, [markers, center, zoom, lyrs]);

  const handleMessage = (raw: string) => {
    try {
      const data = JSON.parse(raw);
      if (data.type === "press" && onMapPress) onMapPress(data.lat, data.lng);
      if (data.type === "marker" && onMarkerPress) {
        let id = data.id;
        if (!isNaN(id)) id = Number(id);
        onMarkerPress(id);
      }
    } catch {}
  };

  useEffect(() => {
    if (mapType != null) return;
    setInternalMapType("default");
  }, [mapType]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const msg = JSON.stringify({ type: "setMapType", lyrs });
    webRef.current?.postMessage(msg);
  }, [lyrs]);

  const doSearch = useCallback(async () => {
    const q = query.trim();
    if (!q) return;
    try {
      setIsSearching(true);
      setResults([]);
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`;
      const res = await fetch(url);
      const data = await res.json();
      setResults(Array.isArray(data) ? data : []);
    } catch {
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  }, [query]);

  const selectResult = useCallback((r: { display_name: string; lat: string; lon: string }) => {
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    setResults([]);
    const title = r.display_name?.split(",")?.[0] ?? "Vị trí";
    if (Platform.OS === "web") {
      window.parent && window.parent.postMessage(JSON.stringify({ type: "setView", lat, lng, zoom: 16 }), "*");
    } else {
      webRef.current?.postMessage(JSON.stringify({ type: "setView", lat, lng, zoom: 16 }));
      webRef.current?.postMessage(JSON.stringify({ type: "tempMarker", lat, lng, title }));
    }
  }, []);

  if (Platform.OS === "web") {
    useEffect(() => {
      const fn = (e: MessageEvent) => {
        if (typeof e.data === "string") handleMessage(e.data);
      };
      window.addEventListener("message", fn);
      return () => window.removeEventListener("message", fn);
    });
    return (
      <View style={[styles.container, { height }, style]}>
        <iframe srcDoc={html} style={{ border: 0, width: "100%", height: "100%" }} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { height }, style]}>
      <WebView
        ref={webRef}
        originWhitelist={["*"]}
        source={{ html }}
        style={styles.webview}
        onMessage={(e) => handleMessage(e.nativeEvent.data)}
        javaScriptEnabled
        domStorageEnabled
      />
      {(mapTypeControls || searchEnabled) && (
        <View pointerEvents="box-none" style={styles.overlay}>
          {searchEnabled && (
            <View style={styles.searchWrap}>
              <View style={styles.searchRow}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Tìm kiếm vị trí..."
                  placeholderTextColor="rgba(255,255,255,0.7)"
                  style={styles.searchInput}
                  returnKeyType="search"
                  onSubmitEditing={doSearch}
                />
                <TouchableOpacity style={styles.searchBtn} onPress={doSearch} disabled={isSearching}>
                  <Text style={styles.searchBtnText}>{isSearching ? "..." : "Tìm"}</Text>
                </TouchableOpacity>
              </View>
              {results.length > 0 && (
                <View style={styles.searchResults}>
                  {results.map((r) => (
                    <TouchableOpacity key={`${r.lat},${r.lon}`} style={styles.searchItem} onPress={() => selectResult(r)}>
                      <Text style={styles.searchItemText} numberOfLines={2}>{r.display_name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}
          {mapTypeControls && (
            <View style={styles.typeRow}>
              <TypeBtn
                label="Mặc định"
                active={effectiveMapType === "default"}
                onPress={() => (mapType == null ? setInternalMapType("default") : undefined)}
                disabled={mapType != null}
              />
              <TypeBtn
                label="Vệ tinh"
                active={effectiveMapType === "satellite"}
                onPress={() => (mapType == null ? setInternalMapType("satellite") : undefined)}
                disabled={mapType != null}
              />
              <TypeBtn
                label="Địa hình"
                active={effectiveMapType === "terrain"}
                onPress={() => (mapType == null ? setInternalMapType("terrain") : undefined)}
                disabled={mapType != null}
              />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function TypeBtn({ label, active, onPress, disabled }: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={[styles.typeBtn, active && styles.typeBtnActive, disabled && styles.typeBtnDisabled]} onPress={onPress} disabled={disabled}>
      <Text style={[styles.typeText, active && styles.typeTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: "#0A1628" },
  webview: { flex: 1, backgroundColor: "transparent" },
  overlay: { position: "absolute", top: 10, left: 10, right: 10 },
  typeRow: { flexDirection: "row", gap: 8, alignSelf: "flex-start", marginTop: 10 },
  typeBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  typeBtnActive: { backgroundColor: "rgba(0,200,151,0.22)", borderColor: "rgba(0,200,151,0.6)" },
  typeBtnDisabled: { opacity: 0.7 },
  typeText: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "700" as const },
  typeTextActive: { color: "#fff" },
  searchWrap: { width: "100%" },
  searchRow: { flexDirection: "row", gap: 8 },
  searchInput: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: "#fff", fontSize: 14, fontWeight: "600" as const },
  searchBtn: { paddingHorizontal: 14, borderRadius: 12, backgroundColor: "rgba(0,200,151,0.85)", alignItems: "center", justifyContent: "center" },
  searchBtnText: { color: "#fff", fontSize: 13, fontWeight: "800" as const },
  searchResults: { marginTop: 8, backgroundColor: "rgba(0,0,0,0.7)", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", borderRadius: 12, overflow: "hidden" },
  searchItem: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" },
  searchItemText: { color: "#fff", fontSize: 12, fontWeight: "600" as const },
});
