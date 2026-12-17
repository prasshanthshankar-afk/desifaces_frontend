import { Redirect, useLocalSearchParams } from "expo-router";
export default function LegacyFaceRoute() {
  const params = useLocalSearchParams();
  return <Redirect href={{pathname:"/(tabs)/creator",params:{...params,tab:"image"}} as any}/>;
}
