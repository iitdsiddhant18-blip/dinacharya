import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import React from 'react';
import { StyleSheet } from 'react-native';
import { FloatingTabBar } from '@/components/ui/FloatingTabBar';
import { DOCK_TABS } from '@/components/ui/tab-config';

export default function TabsLayout() {
  return (
    <Tabs>
      <TabSlot/>
      <TabList style={styles.hiddenTabList}>
        {DOCK_TABS.map((tab) => (
          <TabTrigger href={tab.href} key={tab.name} name={tab.name} />
        ))}
      </TabList>
      <FloatingTabBar />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  hiddenTabList: {
    display: 'none',
  },
});
