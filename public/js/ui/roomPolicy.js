import { t } from '../../../shared/i18n.js';
export const reversePolicyLabel = room => room?.allowReverse === true ? t('允许倒转玩家') : t('不允许倒转玩家');
