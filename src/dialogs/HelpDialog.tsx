import { useState } from 'react';
import { Modal } from '../components/Modal';
import { closeDialog, useApp, type Screen } from '../store/app';

type Topic = [title: string, text: string];

const HELP: Partial<Record<Screen, Topic[]>> = {
  home: [
    ['Search', 'Type a song, artist or album in the search bar at the bottom. You can also paste a Spotify link to a song, album or playlist.'],
    ['Song book', 'Your playlists, albums and Liked Songs. Open one to see its songs, tick the ones you want, then sing or reserve them.'],
    ['Lyrics marks', '✓ timed lyrics · ~ lyrics without timing (estimated) · ✗ no lyrics (these songs are skipped).'],
    ['Reserved', 'Songs you reserve wait in the list on the right. Move or remove them, shuffle the order (the shuffle button), then press "Start singing".'],
    ['Photos', 'All group photos from your karaoke nights. Download them one by one or all at once (zip), or delete them.'],
  ],
  break: [
    ['The break', 'Between songs you see the next song and who sings what. The song starts by itself when the timer runs out. Pause the timer, or start right away.'],
    ['Who sings what', 'Every singer gets a part (a "role"). Roles are shuffled before each song. Pick another MIC on a card to swap parts, or press "Shuffle singers".'],
    ['The colours', 'Each singer has a colour. Lines in your colour are yours. EVERYONE lines are for the whole group. A label like "LUCAS + SAM" means those two sing together.'],
    ['Group photo', 'After the 3rd song, and then every hour, the group takes a photo before the next song. The camera takes it by itself after 30 seconds, so you have time for the pose. "More photos" adds 30 seconds to the break for each extra photo.'],
    ['Wrong lyrics?', 'If the lyrics belong to another version of the song, pick a different version (under More).'],
  ],
  karaoke: [
    ['Reading the lyrics', 'The big line is the one being sung now, in the colour of whoever sings it. The lines below are coming up next. The coloured bar before a line shows who sings it.'],
    ['Pauses', 'During an intro or an instrumental part, a bar fills up until the singing starts again. Dots count down the last seconds before your part.'],
    ['Sync', 'Lyrics too early or too late? Press + if the lyrics come before the music, − if they come after it. Each press moves them a quarter second. Polyoky remembers it for this song. Keys: [ and ].'],
    ['Highlighting', 'Lyrics are timed per line, so by default the whole line lights up when it starts. In Settings you can choose "word by word" (an estimate). Songs with real word timing always colour in word by word.'],
    ['Pause and skip', 'Pause with Space. Click or drag the bar to jump to another part of the song. ⏭ goes to the next song; ↺ starts this one over.'],
  ],
};

const KEYS: Array<[string, string]> = [
  ['Space', 'Pause / continue (the song continues after a 3-second countdown)'],
  ['← / →', 'Back / forward 5 seconds'],
  ['[ / ]', 'Lyrics earlier / later (sync)'],
  ['N', 'Next song (press twice)'],
  ['R', 'Restart the song (press twice)'],
  ['F', 'Fullscreen'],
  ['?', 'This help'],
  ['Enter', 'Break screen: start the song now'],
  ['Esc', 'Close a popup'],
];

export function HelpDialog() {
  const screen = useApp((s) => s.screen);
  const topics = HELP[screen];
  const [tab, setTab] = useState<'screen' | 'keys'>(topics ? 'screen' : 'keys');

  return (
    <Modal title="Help" onClose={closeDialog} wide>
      {topics && (
        <div className="tabs">
          <button className={tab === 'screen' ? 'is-selected' : ''} onClick={() => setTab('screen')}>This screen</button>
          <button className={tab === 'keys' ? 'is-selected' : ''} onClick={() => setTab('keys')}>Keyboard shortcuts</button>
        </div>
      )}
      {tab === 'screen' && topics ? (
        <dl className="help-topics">
          {topics.map(([title, text]) => (
            <div key={title}><dt>{title}</dt><dd>{text}</dd></div>
          ))}
        </dl>
      ) : (
        <dl className="shortcuts">
          {KEYS.map(([key, text]) => (
            <div key={key}><dt><kbd>{key}</kbd></dt><dd>{text}</dd></div>
          ))}
        </dl>
      )}
    </Modal>
  );
}
