import { useEffect } from 'react';
import { unlockAudio } from './audio/sound';
import { TEXT_SCALE, useApp } from './store/gameStore';
import { GameScreen } from './ui/screens/GameScreen';
import { HowToScreen } from './ui/screens/HowToScreen';
import { SettingsScreen } from './ui/screens/SettingsScreen';
import { SetupScreen } from './ui/screens/SetupScreen';
import { TitleScreen } from './ui/screens/TitleScreen';
import { ZukanScreen } from './ui/screens/ZukanScreen';

export function App() {
  const screen = useApp((s) => s.screen);
  const hasGame = useApp((s) => s.game !== null);
  const textSize = useApp((s) => s.prefs.textSize);

  // iPhone は画面にふれるまで音を出せないので、最初のタップで音をオンにする
  useEffect(() => {
    const on = () => unlockAudio();
    window.addEventListener('pointerdown', on);
    return () => window.removeEventListener('pointerdown', on);
  }, []);

  return (
    <div className="app" data-fs={textSize} style={{ ['--fs' as string]: TEXT_SCALE[textSize] ?? 1 }}>
      {screen === 'title' && <TitleScreen />}
      {screen === 'setup' && <SetupScreen />}
      {screen === 'howto' && <HowToScreen />}
      {screen === 'settings' && <SettingsScreen />}
      {screen === 'zukan' && <ZukanScreen />}
      {screen === 'game' && hasGame && <GameScreen />}
    </div>
  );
}
