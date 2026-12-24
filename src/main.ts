import './ui/hud.css';
import { StageEngine } from './core/Engine';

const container = document.getElementById('stage-root');
if (!container) {
  throw new Error('Missing #stage-root container');
}

new StageEngine(container);
