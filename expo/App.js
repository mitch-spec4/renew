/* Renew in Expo: shows the app's page (web.js) and connects it to the phone (phone.js). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, KeyboardAvoidingView, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import html, { version } from './web';
import { handle, open, phoneState } from './phone';

// Storage belongs to this address, so changing it would hide everyone's saved items
const HOME = 'https://renew.local/';

function Renew() {
  const web = useRef(null), ready = useRef(false), focus = useRef(null);
  const [page, setPage] = useState(null);
  const insets = useSafeAreaInsets(), dark = useColorScheme() === 'dark';
  const js = useCallback(code => web.current?.injectJavaScript(code + ';true;'), []);
  const refresh = useCallback(async () => js(`window.__setPhone&&__setPhone(${JSON.stringify(await phoneState(version))})`), [js]);

  useEffect(() => { phoneState(version).then(s => setPage(html.replace('__STATE__', () => JSON.stringify(s)))); }, []);

  useEffect(() => {
    const show = r => {
      const id = r?.notification.request.content.data?.focus; if (!id) return;
      Notifications.clearLastNotificationResponse();
      if (ready.current) js(`window.__native&&__native.focus(${JSON.stringify(id)})`); else focus.current = id;
    };
    show(Notifications.getLastNotificationResponse());
    let last = AppState.currentState;
    const subs = [
      Notifications.addNotificationResponseReceivedListener(show),
      AppState.addEventListener('change', async s => {
        if (!ready.current) { last = s; return; }
        if (s === 'background') js('window.__native&&__native.pause()');
        if (s === 'active' && last === 'background') { await refresh(); js('window.__native&&__native.resume()'); }
        if (s !== 'inactive') last = s;
      }),
      BackHandler.addEventListener('hardwareBackPress', () => {
        if (!ready.current) return false;
        js(`window.ReactNativeWebView.postMessage(JSON.stringify({m:'back',a:[!!(window.__native&&__native.back())]}))`);
        return true;
      })
    ];
    return () => subs.forEach(s => s.remove());
  }, [js, refresh]);

  const onMessage = e => {
    let d; try { d = JSON.parse(e.nativeEvent.data); } catch (err) { return; }
    if (d.m === 'back') { if (!d.a[0]) BackHandler.exitApp(); return; }
    handle(d, async (id, value) => {
      if (d.m === 'askNotifications') await refresh();
      js(`window.__native&&__native.done(${JSON.stringify(id)},${JSON.stringify(value)})`);
    });
  };
  const onLoad = () => {
    ready.current = true;
    if (focus.current) { js(`window.__native&&__native.focus(${JSON.stringify(focus.current)})`); focus.current = null; }
  };
  const bg = dark ? '#0e0d14' : '#ffffff';
  return (
    <View style={{ flex: 1, backgroundColor: '#5b3df5', paddingTop: insets.top }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: bg }}>
        <View style={{ flex: 1, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
        {page && <WebView ref={web} source={{ html: page, baseUrl: HOME }} originWhitelist={['*']} style={{ flex: 1, backgroundColor: bg }}
          onMessage={onMessage} onLoadEnd={onLoad} domStorageEnabled javaScriptEnabled textZoom={100} bounces={false} overScrollMode="never" setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={r => { if (r.url.startsWith(HOME) || r.url.startsWith('about:')) return true; open(r.url); return false; }} />}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

export default function App() {
  return <SafeAreaProvider><Renew /></SafeAreaProvider>;
}
