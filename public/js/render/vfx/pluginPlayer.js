import { skillRecordOf } from './skills.js';
import { UF } from '../../../../shared/constants.js';
import { createPluginPlayer } from './createPluginPlayer.js';

export const { PluginFxPlayer } = createPluginPlayer({ skillRecordOf, UF });
