import { Redirect, useLocalSearchParams } from "expo-router";
export default function LegacyConversationRoute(){ const params=useLocalSearchParams(); return <Redirect href={{pathname:"/(tabs)/conversation",params} as any}/>; }
