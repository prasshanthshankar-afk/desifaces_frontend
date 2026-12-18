import React from "react";
import { Tabs, usePathname } from "expo-router";
import { Text } from "react-native";
import { workspaceTabForPath, type WorkspaceTab } from "../../core/studio/workspaceNavigationPresentation";
import { Ionicons } from "@expo/vector-icons";

import { DF } from "../../core/theme/colors";

function TabIcon({
  focused,
  color,
  name,
}: {
  focused: boolean;
  color: string;
  name: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Ionicons
      name={name}
      size={focused ? 23 : 22}
      color={color}
      style={{ marginBottom: 2 }}
    />
  );
}

const hiddenTabOptions = {
  href: null,
  tabBarItemStyle: { display: "none" as const },
};

export default function TabsLayout() {
  const visualTab = workspaceTabForPath(usePathname());
  const visualColor = (tab: WorkspaceTab, fallback: string) => visualTab ? visualTab === tab ? DF.brandStrong : "rgba(255,255,255,0.62)" : fallback;
  const visualFocused = (tab: WorkspaceTab, actual: boolean) => visualTab ? visualTab === tab : actual;
  const visualLabel = (tab: WorkspaceTab, title: string) => function WorkspaceTabLabel({ color }: { color: string }) {
    return <Text style={{ color: visualColor(tab, color), fontSize: 11, fontWeight: "600", textAlign: "center" }}>{title}</Text>;
  };
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: DF.brandStrong,
        tabBarInactiveTintColor: "rgba(255,255,255,0.62)",
        tabBarHideOnKeyboard: true,
        tabBarAllowFontScaling: true,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          letterSpacing: 0.1,
          marginTop: 2,
        },
        tabBarItemStyle: {
          minWidth: 48,
          paddingHorizontal: 2,
        },
        tabBarStyle: {
          backgroundColor: DF.night,
          borderTopColor: "rgba(255,255,255,0.10)",
          borderTopWidth: 1,
          paddingTop: 4,
          paddingHorizontal: 8,
        },
        tabBarIconStyle: {
          marginTop: 1,
        },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: "Home",
          tabBarLabel: visualLabel("dashboard", "Home"),
          tabBarIcon: ({ focused, color }) => (
            <TabIcon focused={visualFocused("dashboard", focused)} color={visualColor("dashboard", color)} name="home-outline" />
          ),
        }}
      />

      <Tabs.Screen name="creator" options={{title:"Create", tabBarLabel:visualLabel("creator","Create"), tabBarIcon:({focused,color})=><TabIcon focused={visualFocused("creator",focused)} color={visualColor("creator",color)} name="sparkles-outline"/>}} />
      <Tabs.Screen name="conversation" options={{title:"Stories", tabBarLabel:visualLabel("conversation","Stories"), tabBarIcon:({focused,color})=><TabIcon focused={visualFocused("conversation",focused)} color={visualColor("conversation",color)} name="people-outline"/>}} />
      <Tabs.Screen name="media" options={{title:"Saved", tabBarLabel:visualLabel("media","Saved"), tabBarIcon:({focused,color})=><TabIcon focused={visualFocused("media",focused)} color={visualColor("media",color)} name="albums-outline"/>}} />
      <Tabs.Screen name="more" options={{title:"More", tabBarLabel:visualLabel("more","More"), tabBarIcon:({focused,color})=><TabIcon focused={visualFocused("more",focused)} color={visualColor("more",color)} name="menu-outline"/>}} />
      <Tabs.Screen name="face" options={hiddenTabOptions} />
      <Tabs.Screen name="audio" options={hiddenTabOptions} />
      <Tabs.Screen name="fusion" options={hiddenTabOptions} />
      <Tabs.Screen name="settings" options={hiddenTabOptions} />
      <Tabs.Screen name="billing" options={hiddenTabOptions} />
    </Tabs>
  );
}
