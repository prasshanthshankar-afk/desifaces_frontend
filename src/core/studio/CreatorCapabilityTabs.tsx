import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { DF } from "../theme/colors";
import { CREATOR_TABS, CreatorTab } from "./creatorNavigation";

export default function CreatorCapabilityTabs({ active }: { active: CreatorTab }) {
  return <View style={styles.row} accessibilityLabel="Creator Studio capabilities">
    {CREATOR_TABS.map(({id,label}) => <Pressable key={id}
      accessibilityRole="tab" accessibilityState={{selected: active === id}}
      style={[styles.button,active===id && styles.active]}
      onPress={() => { if (id !== active) router.setParams({tab:id}); }}>
      <Text style={[styles.label,active===id && styles.selected]}>{label}</Text>
    </Pressable>)}
  </View>;
}
const styles = StyleSheet.create({
  row:{flexDirection:"row",gap:8,paddingHorizontal:16,paddingVertical:8},
  button:{flex:1,minWidth:0,paddingVertical:10,paddingHorizontal:4,minHeight:48,borderRadius:12,borderWidth:1,borderColor:DF.border,alignItems:"center",justifyContent:"center",backgroundColor:DF.surface},
  active:{borderColor:DF.brandStrong,backgroundColor:DF.brandSoft},
  label:{color:DF.textSoft,fontSize:14,fontWeight:"700",textAlign:"center"},
  selected:{color:DF.brandStrong},
});
