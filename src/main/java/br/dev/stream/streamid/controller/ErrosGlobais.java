package br.dev.stream.streamid.controller;

import jakarta.persistence.EntityNotFoundException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.NoSuchElementException;

@RestControllerAdvice
public class ErrosGlobais {

    // Monta o corpo padrão de erro
    private ResponseEntity resposta(HttpStatus status, String mensagem) {
        Map corpo = new LinkedHashMap();
        corpo.put("timestamp", LocalDateTime.now().toString());
        corpo.put("status", status.value());
        corpo.put("erro", status.getReasonPhrase());
        corpo.put("mensagem", mensagem);
        return ResponseEntity.status(status).body(corpo);
    }

    // 404 - recurso não encontrado
    @ExceptionHandler({EntityNotFoundException.class, NoSuchElementException.class})
    public ResponseEntity naoEncontrado(Exception e) {
        return resposta(HttpStatus.NOT_FOUND, "Recurso não encontrado.");
    }

    // 400 - validação (@Valid)
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity validacao(MethodArgumentNotValidException e) {
        String mensagem = e.getBindingResult().getFieldErrors().stream()
                .map(f -> f.getField() + ": " + f.getDefaultMessage())
                .reduce((a, b) -> a + "; " + b)
                .orElse("Dados inválidos.");
        return resposta(HttpStatus.BAD_REQUEST, mensagem);
    }

    // 400 - JSON malformado ou ausente
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity jsonInvalido(HttpMessageNotReadableException e) {
        return resposta(HttpStatus.BAD_REQUEST, "Corpo da requisição inválido ou ausente.");
    }

    // 400 - parâmetro obrigatório faltando (ex.: usuarioId)
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity parametroFaltando(MissingServletRequestParameterException e) {
        return resposta(HttpStatus.BAD_REQUEST, "Parâmetro obrigatório ausente: " + e.getParameterName());
    }

    // 400 - tipo errado (ex.: /playlists/abc em vez de número)
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity tipoInvalido(MethodArgumentTypeMismatchException e) {
        return resposta(HttpStatus.BAD_REQUEST, "Valor inválido para o parâmetro: " + e.getName());
    }

    // 400 - regra de negócio
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity argumentoInvalido(IllegalArgumentException e) {
        return resposta(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    // 405 - método HTTP não permitido
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity metodoNaoPermitido(HttpRequestMethodNotSupportedException e) {
        return resposta(HttpStatus.METHOD_NOT_ALLOWED, "Método HTTP não permitido nesta rota.");
    }

    // 409 - violação de integridade (duplicado, chave estrangeira...)
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity conflito(DataIntegrityViolationException e) {
        e.printStackTrace();
        return resposta(HttpStatus.CONFLICT, "Operação viola uma regra de integridade dos dados.");
    }

    // 413 - arquivo muito grande (upload de mídia)
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity arquivoGrande(MaxUploadSizeExceededException e) {
        return resposta(HttpStatus.valueOf(413), "Arquivo excede o tamanho máximo permitido.");
    }

    // 500 - erro ao ler/gravar arquivos (Armazenamento)
    @ExceptionHandler(IOException.class)
    public ResponseEntity erroArquivo(IOException e) {
        e.printStackTrace();
        return resposta(HttpStatus.INTERNAL_SERVER_ERROR, "Erro ao processar o arquivo.");
    }

    // 500 - qualquer outro erro não previsto
    @ExceptionHandler(Exception.class)
    public ResponseEntity generico(Exception e) {
        e.printStackTrace();
        return resposta(
                HttpStatus.INTERNAL_SERVER_ERROR,
                e.getClass().getSimpleName() + ": " + e.getMessage()
        );
    }
}