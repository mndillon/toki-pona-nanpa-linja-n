// Local, bounded Zstandard decoder for Anki archive import. No file or network IO.
package main
import (
 "bytes"
 "io"
 "runtime/debug"
 "syscall/js"
 "anki-local-zstd/zstd"
)
func main(){
 debug.SetMemoryLimit(128 << 20)
 fn := js.FuncOf(func(_ js.Value, args []js.Value) (result any) {
  defer func(){if recover()!=nil{result="Invalid Zstandard stream"}}()
  if len(args)!=2 || args[1].Type()!=js.TypeNumber {return "Invalid decompression request"}
  max:=args[1].Int(); n:=args[0].Get("byteLength").Int()
  if max<0 || max>32<<20 || n<=0 || n>32<<20 {return "Zstandard size limit"}
  input:=make([]byte,n); if js.CopyBytesToGo(input,args[0])!=n{return "Invalid compressed bytes"}
  r:=zstd.NewReader(bytes.NewReader(input))
  out,err:=io.ReadAll(io.LimitReader(r,int64(max)+1))
  if len(out)>max{return "Zstandard decompressed size limit"}
  if err!=nil{return "Invalid Zstandard stream: "+err.Error()}
  arr:=js.Global().Get("Uint8Array").New(len(out));js.CopyBytesToJS(arr,out);return arr
 })
 js.Global().Set("ankiDecodeZstdBounded",fn)
 select{}
}
