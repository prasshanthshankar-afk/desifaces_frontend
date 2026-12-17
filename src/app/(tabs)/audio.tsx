import { Redirect, useLocalSearchParams } from "expo-router";
export default function LegacyAudioRoute() {
  const params = useLocalSearchParams();
  return <Redirect href={{pathname:"/(tabs)/creator",params:{...params,tab:"voice"}} as any}/>;
}
