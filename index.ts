import 'expo-router/entry';
import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import {
  handleWidgetTaskAction,
  markWidgetRuntimeInitialized,
} from './src/services/widget-runtime';

if (Platform.OS === 'android') {
  registerWidgetTaskHandler(handleWidgetTaskAction);
  markWidgetRuntimeInitialized();
}
