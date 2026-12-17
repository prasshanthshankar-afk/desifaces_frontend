import React from "react";
import { Tabs } from "expo-router";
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
      size={focused ? 20 : 19}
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
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: DF.cyan,
        tabBarInactiveTintColor: "rgba(255,255,255,0.62)",
        tabBarHideOnKeyboard: true,
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontSize: 9.5,
          fontWeight: "800",
          letterSpacing: 0.1,
          marginTop: 2,
        },
        tabBarItemStyle: {
          minWidth: 48,
          maxWidth: 100,
          marginHorizontal: 2,
          paddingHorizontal: 2,
        },
        tabBarStyle: {
          backgroundColor: DF.night,
          borderTopColor: "rgba(255,255,255,0.10)",
          borderTopWidth: 1,
          height: 72,
          paddingTop: 8,
          paddingBottom: 10,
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
          tabBarIcon: ({ focused, color }) => (
            <TabIcon focused={focused} color={color} name="home-outline" />
          ),
        }}
      />

      <Tabs.Screen name="creator" options={{title:"Create", tabBarIcon:({focused,color})=><TabIcon focused={focused} color={color} name="sparkles-outline"/>}} />
      <Tabs.Screen name="conversation" options={{title:"Stories", tabBarIcon:({focused,color})=><TabIcon focused={focused} color={color} name="people-outline"/>}} />
      <Tabs.Screen name="media" options={{title:"Saved", tabBarIcon:({focused,color})=><TabIcon focused={focused} color={color} name="albums-outline"/>}} />
      <Tabs.Screen name="more" options={{title:"More", tabBarIcon:({focused,color})=><TabIcon focused={focused} color={color} name="menu-outline"/>}} />
      <Tabs.Screen name="face" options={hiddenTabOptions} />
      <Tabs.Screen name="audio" options={hiddenTabOptions} />
      <Tabs.Screen name="fusion" options={hiddenTabOptions} />
      <Tabs.Screen name="settings" options={hiddenTabOptions} />
      <Tabs.Screen name="billing" options={hiddenTabOptions} />
    </Tabs>
  );
}
