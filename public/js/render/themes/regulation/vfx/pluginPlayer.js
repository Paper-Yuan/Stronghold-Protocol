import { skillRecordOf } from './skills.js';
import { UF } from '/client-shared/constants.js';
import { createPluginPlayer } from '../../../vfx/createPluginPlayer.js';

export const { PluginFxPlayer } = createPluginPlayer({ skillRecordOf, UF });
