"""Expose the local model's cumulative token boundaries for precise edits."""
import sys
import onnx

graph = onnx.load(sys.argv[1])
graph.graph.output.append(onnx.helper.make_tensor_value_info(
    "/encoder/CumSum_output_0", onnx.TensorProto.INT64, [None]))
onnx.save(graph, sys.argv[2])
