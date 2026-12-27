const CARD = { width: 1080, height: 1350 };
export const GAME_URL = 'https://andreiyurik.github.io/';

export function cardText(game) {
  const { stats, ending, pages, dedication, player, map } = game;
  const minutes = Math.max(1, Math.round(game.time / 60));
  if (ending.kind === 'stone') {
    return {
      title: '5364 м. Камень.', name: dedication,
      detail: `${minutes} мин пути · страниц дневника: ${pages.length} из 7 · пирамидок: ${stats.cairns}`,
      message: dedication ? `Имя «${dedication}» теперь на камне у Эвереста.` : 'Путь от Луклы до камня у Эвереста пройден.',
    };
  }
  const altitude = Math.round(player.altitude).toLocaleString('ru-RU');
  return {
    title: `${altitude} м. Дальше не вышло.`, name: '',
    detail: `${map.zoneAt(player.x).name} · ${minutes} мин пути`,
    message: `Гора остановила меня на ${altitude} м. А как высоко дойдёшь ты?`,
  };
}

function fitted(context, text, weight, size, family, width) {
  let current = size;
  do {
    context.font = `${weight} ${current}px ${family}`;
    current -= 4;
  } while (context.measureText(text).width > width && current > 20);
}

export function paintCard(scene, focus, text, brightness = 1) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, CARD);
  const context = canvas.getContext('2d');
  const cropWidth = Math.min(scene.width, scene.height * (CARD.width / CARD.height));
  const cropHeight = cropWidth * (CARD.height / CARD.width);
  const left = Math.min(scene.width - cropWidth, Math.max(0, focus * scene.width - cropWidth / 2));
  context.imageSmoothingQuality = 'high';
  context.filter = `brightness(${brightness})`;
  context.drawImage(scene, left, (scene.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, CARD.width, CARD.height);
  context.filter = 'none';
  const shade = context.createLinearGradient(0, 860, 0, CARD.height);
  shade.addColorStop(0, 'rgba(8,13,22,0)');
  shade.addColorStop(0.4, 'rgba(8,13,22,.82)');
  shade.addColorStop(1, 'rgba(8,13,22,.96)');
  context.fillStyle = shade;
  context.fillRect(0, 860, CARD.width, CARD.height - 860);
  const sign = '"Sofia Sans Extra Condensed", sans-serif';
  const body = '"Sofia Sans", sans-serif';
  const width = CARD.width - 144;
  context.fillStyle = '#ffffff';
  fitted(context, text.title, 800, 128, sign, width);
  context.fillText(text.title, 72, 1128);
  if (text.name) {
    context.fillStyle = '#f6cf6b';
    fitted(context, text.name, 500, 84, '"Caveat", cursive', width);
    context.fillText(text.name, 72, 1012);
  }
  context.fillStyle = '#dfe5ea';
  fitted(context, text.detail, 400, 34, body, width);
  context.fillText(text.detail, 72, 1190);
  context.fillStyle = '#f0b92d';
  context.font = `700 38px ${body}`;
  context.fillText('andreiyurik.github.io', 72, 1272);
  return new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
}

export async function shareCard(game, renderer) {
  const text = cardText(game);
  const x = game.ending.kind === 'stone' ? game.map.stoneX : game.player.x;
  const blob = await paintCard(renderer.canvas, renderer.screen(x, 0)[0] / renderer.width, text, game.ending.kind === 'death' ? 2.1 : 1);
  const file = new File([blob], 'everest-base-camp.png', { type: 'image/png' });
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${text.message}\n${GAME_URL}` });
      return 'Готово';
    } catch (error) {
      if (error.name === 'AbortError') return null;
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  const copied = await navigator.clipboard?.writeText(`${text.message}\n${GAME_URL}`).then(() => true, () => false);
  return copied ? 'Открытка сохранена, текст скопирован' : 'Открытка сохранена';
}
