import React, { useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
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
  onMapPress,
  onMarkerPress,
  style,
}: GoogleMapViewProps) {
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
  L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',{maxZoom:20,subdomains:['mt0','mt1','mt2','mt3']}).addTo(map);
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
</script>
</body></html>`;
  }, [markers, center, zoom]);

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

  if (Platform.OS === "web") {
    React.useEffect(() => {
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
        originWhitelist={["*"]}
        source={{ html }}
        style={styles.webview}
        onMessage={(e) => handleMessage(e.nativeEvent.data)}
        javaScriptEnabled
        domStorageEnabled
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", borderRadius: 14, overflow: "hidden", backgroundColor: "#0A1628" },
  webview: { flex: 1, backgroundColor: "transparent" },
});
