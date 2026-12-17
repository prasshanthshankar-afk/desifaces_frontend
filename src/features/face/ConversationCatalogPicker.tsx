import React, { useState } from "react";
import { Modal, FlatList, Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { STUDIO } from "../../core/studio/DenseStudioUI";
export type CatalogChoice={code:string;label:string;raw?:any};
export default function ConversationCatalogPicker({label,value,choices,onChange,disabled=false}:{
  label:string;value:string;choices:CatalogChoice[];onChange:(v:string)=>void;disabled?:boolean;
}){
  const [open,setOpen]=useState(false);const [search,setSearch]=useState("");
  return <View style={{marginTop:10}}>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{setSearch("");setOpen(true);}} style={[styles.field,disabled&&{opacity:0.5}]}>
      <Text style={styles.text}>{choices.find(x=>x.code===value)?.label||value||"Select…"}</Text><Text style={styles.text}>⌄</Text>
    </Pressable>
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setOpen(false)}>
      <View style={styles.modal}>
        <Pressable onPress={()=>setOpen(false)} accessibilityRole="button" style={styles.field}><Text style={styles.text}>Close</Text></Pressable>
        <TextInput value={search} onChangeText={setSearch} placeholder={`Search ${label.toLowerCase()}`} placeholderTextColor={STUDIO.faint} style={styles.search} autoCorrect={false}/>
        <FlatList keyboardShouldPersistTaps="handled" data={choices.filter(x=>(x.code+" "+x.label).toLowerCase().includes(search.toLowerCase()))} keyExtractor={x=>x.code}
          renderItem={({item})=><Pressable style={styles.field} accessibilityRole="button" accessibilityState={{selected:item.code===value}} onPress={()=>{onChange(item.code);setOpen(false);}}>
            <Text style={styles.text}>{item.label}{item.raw?.translate_supported===false?" (TTS only)":""}</Text><Text style={styles.label}>{item.code}</Text>
          </Pressable>} ListEmptyComponent={<Text style={styles.text}>No matching options.</Text>}/>
      </View>
    </Modal>
  </View>;
}
const styles=StyleSheet.create({
  label:{fontSize:12,fontWeight:"700",color:STUDIO.muted},
  field:{minHeight:46,borderWidth:1,borderColor:STUDIO.border,borderRadius:10,padding:10,flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:8,marginTop:5},
  text:{fontSize:13,fontWeight:"600",color:STUDIO.text,flexShrink:1},
  modal:{flex:1,backgroundColor:STUDIO.bg,padding:16,paddingTop:52},
  search:{color:STUDIO.text,borderColor:STUDIO.border,borderWidth:1,borderRadius:10,minHeight:46,padding:10,marginVertical:12},
});
