import './style.css';
import type { CreateApp } from '../core/types';

/** Step 0 のスタブ。起動確認用にタイトルと所持金だけを出す */
export const createApp: CreateApp = ({ root, engine }) => {
  const title = document.createElement('h1');
  title.textContent = 'ひらがなもこもこクレーン';
  const status = document.createElement('p');
  status.textContent = `じゅんびちゅう（${engine.getState().money}えん）`;
  root.replaceChildren(title, status);

  return {
    onFrame: () => {},
    onEvent: () => {},
  };
};
