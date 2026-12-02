import { useCallback, useEffect, useState } from 'react';
import {
  ModalThemeId,
  ModalThemesConfig,
  getCachedModalThemes,
  resolveModalBackgroundUrl,
  subscribeModalThemes,
} from '../services/modalThemesService';

export function useModalThemes() {
  const [config, setConfig] = useState<ModalThemesConfig>(() => getCachedModalThemes());

  useEffect(() => {
    const unsub = subscribeModalThemes((next) => {
      setConfig(next);
    });
    return () => unsub();
  }, []);

  const resolveBg = useCallback(
    (modalId: ModalThemeId = 'global') => resolveModalBackgroundUrl(config, modalId),
    [config]
  );

  return {
    config,
    resolveBg,
  };
}
